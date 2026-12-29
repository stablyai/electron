// Copyright (c) 2016 GitHub, Inc.
// Use of this source code is governed by the MIT license that can be
// found in the LICENSE file.

#include "shell/browser/api/electron_api_debugger.h"

#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/containers/span.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/task/thread_pool.h"
#include "content/public/browser/devtools_agent_host.h"
#include "content/public/browser/web_contents.h"
#include "gin/arguments.h"
#include "gin/object_template_builder.h"
#include "gin/persistent.h"
#include "shell/browser/javascript_environment.h"
#include "shell/common/gin_converters/value_converter.h"
#include "shell/common/gin_helper/handle.h"
#include "shell/common/gin_helper/promise.h"
#include "shell/common/gin_helper/wrappable_pointer_tags.h"
#include "shell/common/node_util.h"
#include "third_party/inspector_protocol/crdtp/cbor.h"
#include "third_party/inspector_protocol/crdtp/json.h"
#include "v8/include/cppgc/allocation.h"
#include "v8/include/v8-cppgc.h"

using content::DevToolsAgentHost;

namespace electron::api {

namespace {

// Next skips nested envelopes, including the entire result.
std::optional<int> ReadReplyId(base::span<const uint8_t> message,
                               bool* has_error) {
  using Tag = crdtp::cbor::CBORTokenTag;
  crdtp::cbor::CBORTokenizer token(crdtp::SpanFrom(message));
  if (token.TokenTag() != Tag::ENVELOPE)
    return std::nullopt;
  token.EnterEnvelope();
  if (token.TokenTag() != Tag::MAP_START)
    return std::nullopt;

  std::optional<int> id;
  token.Next();
  while (token.TokenTag() == Tag::STRING8) {
    auto key = token.GetString8();
    token.Next();
    if (crdtp::SpanEquals(key, crdtp::SpanFrom("id")) &&
        token.TokenTag() == Tag::INT32) {
      id = token.GetInt32();
    } else if (crdtp::SpanEquals(key, crdtp::SpanFrom("error"))) {
      *has_error = true;
    }
    if (token.TokenTag() == Tag::ERROR_VALUE || token.TokenTag() == Tag::DONE)
      break;
    token.Next();
  }
  return id;
}

std::string ConvertReply(base::span<const uint8_t> message) {
  std::string json;
  if (!crdtp::json::ConvertCBORToJSON(crdtp::SpanFrom(message), &json).ok())
    return {};
  return json;
}

}  // namespace

gin::WrapperInfo Debugger::kWrapperInfo =
    electron::MakeWrapperInfo(electron::kElectronDebugger);

Debugger::Debugger(content::WebContents* web_contents)
    : content::WebContentsObserver{web_contents} {}

Debugger::~Debugger() {
  // The host holds a raw client pointer to us. Clear |agent_host_| first so
  // messages dispatched during detach are dropped, not emitted from a dtor.
  if (scoped_refptr<DevToolsAgentHost> agent_host = std::move(agent_host_))
    agent_host->DetachClient(this);
}

bool Debugger::UsesBinaryProtocol() {
  return binary_;
}

void Debugger::FinishRawReply(int id, std::string json) {
  auto entry = pending_requests_.extract(id);
  if (entry.empty())
    return;
  auto& promise = entry.mapped();
  if (json.empty()) {
    promise.RejectWithErrorMessage("Failed to convert protocol reply");
    return;
  }

  v8::HandleScope handle_scope(promise.isolate());
  auto context = promise.GetContext();
  if (context.IsEmpty())
    return;
  v8::Context::Scope context_scope(context);
  v8::Local<v8::Object> buffer;
  if (!electron::Buffer::Copy(promise.isolate(), json).ToLocal(&buffer)) {
    promise.RejectWithErrorMessage("Failed to allocate protocol reply");
    return;
  }
  promise.Resolve(buffer.As<v8::Value>());
}

void Debugger::AgentHostClosed(DevToolsAgentHost* agent_host) {
  DCHECK(agent_host == agent_host_);
  agent_host_ = nullptr;
  ClearPendingRequests();
  Emit("detach", "target closed");
}

void Debugger::DispatchProtocolMessage(DevToolsAgentHost* agent_host,
                                       base::span<const uint8_t> message) {
  // Null while detaching from the destructor; see ~Debugger().
  if (agent_host != agent_host_)
    return;

  v8::Isolate* isolate = JavascriptEnvironment::GetIsolate();
  v8::HandleScope handle_scope(isolate);

  std::string json;
  if (binary_) {
    bool has_error = false;
    auto id = ReadReplyId(message, &has_error);
    if (id && raw_requests_.erase(*id) && !has_error) {
      std::vector<uint8_t> bytes(message.begin(), message.end());
      auto& handle = isolate->GetCppHeap()->GetAllocationHandle();
      if (!base::ThreadPool::PostTaskAndReplyWithResult(
              FROM_HERE, {base::TaskPriority::USER_VISIBLE},
              base::BindOnce(&ConvertReply, std::move(bytes)),
              base::BindOnce(
                  &Debugger::FinishRawReply,
                  gin::WrapPersistent(weak_factory_.GetWeakCell(handle)),
                  *id))) {
        FinishRawReply(*id, {});
      }
      return;
    }
    json = ConvertReply(message);
    if (json.empty() && id) {
      FinishRawReply(*id, {});
      return;
    }
    message = base::as_byte_span(json);
  }

  const std::string_view message_str = base::as_string_view(message);
  std::optional<base::Value> parsed_message = base::JSONReader::Read(
      message_str, base::JSON_REPLACE_INVALID_CHARACTERS);
  if (!parsed_message || !parsed_message->is_dict())
    return;
  base::DictValue& dict = parsed_message->GetDict();
  std::optional<int> id = dict.FindInt("id");
  if (!id) {
    std::string* method = dict.FindString("method");
    if (!method)
      return;
    std::string* session_id = dict.FindString("sessionId");
    base::DictValue* params = dict.FindDict("params");
    Emit("message", *method, params ? std::move(*params) : base::DictValue(),
         session_id ? *session_id : "");
  } else {
    auto it = pending_requests_.find(*id);
    if (it == pending_requests_.end())
      return;

    gin_helper::Promise<base::DictValue> promise = std::move(it->second);
    pending_requests_.erase(it);
    raw_requests_.erase(*id);

    base::DictValue* error = dict.FindDict("error");
    if (error) {
      std::string* error_message = error->FindString("message");
      promise.RejectWithErrorMessage(error_message ? *error_message : "");
    } else {
      base::DictValue* result = dict.FindDict("result");
      if (result) {
        promise.Resolve(*result);
      } else {
        promise.Resolve(base::DictValue());
      }
    }
  }
}

void Debugger::RenderFrameHostChanged(content::RenderFrameHost* old_rfh,
                                      content::RenderFrameHost* new_rfh) {
  // ConnectWebContents uses the primary main frame of the webContents,
  // so if the new_rfh is not the primary main frame, we don't want to
  // reconnect otherwise we'll end up trying to reconnect to a RenderFrameHost
  // that already has a DevToolsAgentHost associated with it.
  if (!agent_host_ || !new_rfh->IsInPrimaryMainFrame())
    return;

  auto* web_contents = content::WebContents::FromRenderFrameHost(new_rfh);

  // The DevToolsAgentHost already follows primary main-frame RenderFrameHost
  // changes within the same WebContents on its own. Disconnecting and
  // reconnecting here is therefore redundant for such navigations, and is
  // actively harmful: it tears down and rebinds the DevTools session mojo
  // pipe, discarding any protocol notifications that the renderer has already
  // emitted onto the pipe. With RenderDocument enabled the main-frame RFH
  // changes on every navigation, so this dropped requests for every page load
  // whenever a debugger was attached. Only reconnect when the WebContents
  // actually changed, which the agent host does not track on its own.
  if (agent_host_->GetWebContents() == web_contents)
    return;

  agent_host_->DisconnectWebContents();
  agent_host_->ConnectWebContents(web_contents);
}

void Debugger::Attach(gin::Arguments* args) {
  std::string protocol_version;
  args->GetNext(&protocol_version);
  base::DictValue options;
  args->GetNext(&options);

  if (agent_host_) {
    args->ThrowTypeError("Debugger is already attached to the target");
    return;
  }

  if (!protocol_version.empty() &&
      !DevToolsAgentHost::IsSupportedProtocolVersion(protocol_version)) {
    args->ThrowTypeError("Requested protocol version is not supported");
    return;
  }

  // web_contents() is reset to null by WebContentsObserver once the
  // observed WebContents has been destroyed.
  if (!web_contents()) {
    args->ThrowTypeError("No target available");
    return;
  }

  agent_host_ = DevToolsAgentHost::GetOrCreateFor(web_contents());
  if (!agent_host_) {
    args->ThrowTypeError("No target available");
    return;
  }

  binary_ = options.FindBool("binary").value_or(false);
  agent_host_->AttachClient(this);
}

bool Debugger::IsAttached() {
  return agent_host_ && agent_host_->IsAttached();
}

void Debugger::Detach() {
  if (!agent_host_)
    return;
  agent_host_->DetachClient(this);
  AgentHostClosed(agent_host_.get());
}

v8::Local<v8::Promise> Debugger::SendCommand(gin::Arguments* args) {
  v8::Isolate* isolate = args->isolate();
  gin_helper::Promise<base::DictValue> promise(isolate);
  v8::Local<v8::Promise> handle = promise.GetHandle();

  if (!agent_host_) {
    promise.RejectWithErrorMessage("No target available");
    return handle;
  }

  std::string method;
  if (!args->GetNext(&method)) {
    promise.RejectWithErrorMessage("Invalid method");
    return handle;
  }

  base::DictValue command_params;
  args->GetNext(&command_params);

  std::string session_id;
  if (args->GetNext(&session_id) && session_id.empty()) {
    promise.RejectWithErrorMessage("Empty session id is not allowed");
    return handle;
  }

  base::DictValue options;
  if (binary_) {
    args->GetNext(&options);
    if (!agent_host_) {
      promise.RejectWithErrorMessage("No target available");
      return handle;
    }
  }

  base::DictValue request;
  int request_id = ++previous_request_id_;
  pending_requests_.emplace(request_id, std::move(promise));
  request.Set("id", request_id);
  request.Set("method", method);
  if (!command_params.empty()) {
    request.Set("params", std::move(command_params));
  }

  if (!session_id.empty()) {
    request.Set("sessionId", session_id);
  }

  const auto json_args = base::WriteJson(request).value_or("");
  if (binary_) {
    std::vector<uint8_t> cbor;
    if (!crdtp::json::ConvertJSONToCBOR(crdtp::SpanFrom(json_args), &cbor)
             .ok()) {
      auto entry = pending_requests_.extract(request_id);
      entry.mapped().RejectWithErrorMessage("Failed to convert protocol command");
      return handle;
    }
    if (options.FindBool("raw").value_or(false))
      raw_requests_.insert(request_id);
    agent_host_->DispatchProtocolMessage(this, cbor);
  } else {
    agent_host_->DispatchProtocolMessage(this, base::as_byte_span(json_args));
  }

  return handle;
}

void Debugger::ClearPendingRequests() {
  raw_requests_.clear();
  for (auto& it : pending_requests_)
    it.second.RejectWithErrorMessage("target closed while handling command");
  pending_requests_.clear();
}

// static
Debugger* Debugger::Create(v8::Isolate* isolate,
                           content::WebContents* web_contents) {
  return cppgc::MakeGarbageCollected<Debugger>(
      isolate->GetCppHeap()->GetAllocationHandle(), web_contents);
}

gin::ObjectTemplateBuilder Debugger::GetObjectTemplateBuilder(
    v8::Isolate* isolate) {
  return gin_helper::EventEmitterMixin<Debugger>::GetObjectTemplateBuilder(
             isolate)
      .SetMethod("attach", &Debugger::Attach)
      .SetMethod("isAttached", &Debugger::IsAttached)
      .SetMethod("detach", &Debugger::Detach)
      .SetMethod("sendCommand", &Debugger::SendCommand);
}

void Debugger::Trace(cppgc::Visitor* visitor) const {
  gin::Wrappable<Debugger>::Trace(visitor);
  visitor->Trace(weak_factory_);
}

const gin::WrapperInfo* Debugger::wrapper_info() const {
  return &kWrapperInfo;
}

const char* Debugger::GetHumanReadableName() const {
  return "Electron / Debugger";
}

}  // namespace electron::api
