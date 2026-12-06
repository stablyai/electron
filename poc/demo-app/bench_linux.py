import os, subprocess, time, glob

ELECTRON = os.environ.get("ELECTRON_BIN", "/home/neil/electron-poc/src/out/Testing/electron")
APP = os.path.dirname(os.path.abspath(__file__))
CLK = os.sysconf("SC_CLK_TCK")

uid = os.getuid()
wl = sorted(glob.glob(f"/run/user/{uid}/wayland-*"))
wl = [os.path.basename(w) for w in wl if not w.endswith(".lock")]
env = os.environ.copy()
extra_args = ["--no-sandbox"]
if wl:
    env["XDG_RUNTIME_DIR"] = f"/run/user/{uid}"
    env["WAYLAND_DISPLAY"] = wl[0]
    extra_args += ["--ozone-platform=wayland"]
    print(f"Display: Wayland ({wl[0]})")
elif os.path.exists("/tmp/.X11-unix/X0"):
    env["DISPLAY"] = ":0"
    print("Display: X11 (:0)")
else:
    print("Display: Xvfb fallback")

def get_tree_cpu(root_pid):
    ppid_map, cmd_map, cpu_map = {}, {}, {}
    for entry in os.listdir("/proc"):
        if not entry.isdigit(): continue
        pid = int(entry)
        try:
            stat = open(f"/proc/{pid}/stat").read()
            rp = stat.rfind(")")
            fields = stat[rp+2:].split()
            ppid = int(fields[1])
            utime, stime = int(fields[11]), int(fields[12])
            cmd = open(f"/proc/{pid}/cmdline").read().replace("\x00", " ")
            ppid_map.setdefault(ppid, []).append(pid)
            cmd_map[pid] = cmd
            cpu_map[pid] = (utime + stime) / CLK
        except Exception:
            pass
    q, seen = [root_pid], set()
    res = {"browser": 0.0, "gpu": 0.0, "renderer": 0.0, "other": 0.0}
    while q:
        p = q.pop()
        if p in seen: continue
        seen.add(p)
        if p in cpu_map:
            cmd = cmd_map.get(p, "")
            if "--type=gpu-process" in cmd: res["gpu"] += cpu_map[p]
            elif "--type=renderer" in cmd: res["renderer"] += cpu_map[p]
            elif "--type=" in cmd: res["other"] += cpu_map[p]
            else: res["browser"] += cpu_map[p]
        q.extend(ppid_map.get(p, []))
    return res

print("\n%-14s %8s %10s %10s %10s  (6.0s window, 3.5s warmup)" % ("Mode", "Total%", "Renderer%", "GPU/Viz%", "Browser%"))
print("-" * 62)

for mode in ["idle", "css_50", "js10_50", "dcomp_50"]:
    e = env.copy()
    e["POC_MODE"] = mode
    cmd = [ELECTRON, APP] + extra_args
    if not wl and "DISPLAY" not in e:
        cmd = ["xvfb-run", "-a"] + cmd
    p = subprocess.Popen(cmd, env=e, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(3.5)
        t0 = time.monotonic()
        c0 = get_tree_cpu(p.pid)
        time.sleep(6.0)
        t1 = time.monotonic()
        c1 = get_tree_cpu(p.pid)
        dt = t1 - t0
        d = {k: max(0.0, (c1[k] - c0[k]) / dt * 100.0) for k in c0}
        tot = sum(d.values())
        print("%-14s %7.2f%% %9.2f%% %9.2f%% %9.2f%%" % (mode, tot, d["renderer"], d["gpu"], d["browser"]), flush=True)
    finally:
        p.terminate()
        try: p.wait(timeout=3)
        except Exception: p.kill()
        time.sleep(0.5)
