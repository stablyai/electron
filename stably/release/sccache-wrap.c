// Keeps assembly away from sccache, which misreads clang-cl's -oobj/... for it
// when targeting Windows on ARM. Everything else is passed on to sccache.
#define UNICODE
#define _UNICODE
#include <stdlib.h>
#include <wchar.h>
#include <windows.h>

static const wchar_t* skip_argv0(const wchar_t* s) {
  if (*s == L'"') {
    s++;
    while (*s && *s != L'"')
      s++;
    if (*s == L'"')
      s++;
  } else {
    while (*s && *s != L' ' && *s != L'	')
      s++;
  }
  while (*s == L' ' || *s == L'	')
    s++;
  return s;
}

int wmain(void) {
  const wchar_t* raw = GetCommandLineW();
  const wchar_t* rest = skip_argv0(raw);
  int bypass =
      (wcsstr(rest, L" -oobj/") != NULL) || (wcsstr(rest, L".S") != NULL);
  wchar_t* cmd = NULL;
  if (bypass) {
    cmd = _wcsdup(rest);
  } else {
    wchar_t sc[1024];
    DWORD n = GetEnvironmentVariableW(L"SCCACHE_PATH", sc, 1024);
    if (n == 0 || n >= 1024)
      wcscpy(sc, L"sccache");
    size_t len = wcslen(sc) + wcslen(rest) + 8;
    cmd = (wchar_t*)malloc(len * sizeof(wchar_t));
    swprintf(cmd, len, L"%c%ls%c %ls", 34, sc, 34, rest);
  }
  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  ZeroMemory(&si, sizeof(si));
  ZeroMemory(&pi, sizeof(pi));
  si.cb = sizeof(si);
  if (!CreateProcessW(NULL, cmd, NULL, NULL, TRUE, 0, NULL, NULL, &si, &pi)) {
    free(cmd);
    return 127;
  }
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code = 1;
  GetExitCodeProcess(pi.hProcess, &code);
  CloseHandle(pi.hProcess);
  CloseHandle(pi.hThread);
  free(cmd);
  return (int)code;
}
