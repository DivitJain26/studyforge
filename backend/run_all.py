#!/usr/bin/env python
"""Start all five StudyForge backend services for local development.

    python backend/run_all.py

Each service is its own Django process on its own port. Press Ctrl+C to stop
them all. Works on Windows, macOS and Linux. Extra arguments are passed to
`runserver` (for example `--noreload`).
"""
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parent
SERVICES = [
    ("auth-service", 8001),
    ("document-service", 8002),
    ("ai-service", 8003),
    ("study-service", 8004),
    ("progress-service", 8005),
]
POSIX = os.name == "posix"


def start(name, port, extra):
    command = [sys.executable, "manage.py", "runserver", f"127.0.0.1:{port}", *extra]
    # Django's auto-reloader runs the real server in a child process. Giving each
    # service its own process group lets stop() take down the whole tree, so no
    # orphaned server is left holding a port.
    group = {"start_new_session": True} if POSIX else {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
    return subprocess.Popen(command, cwd=BACKEND / name, **group)


def stop(process):
    if process.poll() is not None:
        return
    if POSIX:
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    else:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(process.pid)], capture_output=True, check=False)


def interrupt(signum, frame):
    raise KeyboardInterrupt


def main():
    signal.signal(signal.SIGTERM, interrupt)  # stop cleanly when killed, not only on Ctrl+C
    processes = []
    try:
        for name, port in SERVICES:
            processes.append((name, start(name, port, sys.argv[1:])))
            print(f"  {name:<18} http://127.0.0.1:{port}", flush=True)
        print("\nAll services starting. Press Ctrl+C to stop.\n", flush=True)
        while True:
            for name, process in processes:
                if process.poll() is not None:
                    print(f"\n{name} exited with code {process.returncode}. Stopping the others.", flush=True)
                    return process.returncode or 1
            time.sleep(1)
    except KeyboardInterrupt:
        print("\nStopping services...", flush=True)
        return 0
    finally:
        for _, process in processes:
            stop(process)
        for _, process in processes:
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()


if __name__ == "__main__":
    sys.exit(main())
