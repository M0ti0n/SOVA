"""SOVA MCP bridge: for AI apps that start an MCP server as a program (stdio) instead of connecting to a
URL – e.g. Claude Desktop's claude_desktop_config.json. It passes every message between the app (stdin/stdout)
and SOVA's /mcp on the server. Only Python is needed (no extra packages).

    py sova_mcp_bridge.py http://SERVER:8095/mcp            (the key in the environment variable SOVA_KEY)
    py sova_mcp_bridge.py http://SERVER:8095/mcp --key sova_…

Claude Desktop (Settings → Developer → Edit config), for example:

    {"mcpServers": {"sova": {
        "command": "py",
        "args": ["C:\\\\SOVA\\\\tools\\\\sova_mcp_bridge.py", "http://SERVER:8095/mcp"],
        "env": {"SOVA_KEY": "sova_…"}}}}

Messages that can't reach SOVA get a JSON-RPC error back, so the AI app tells the user what is wrong.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request


def main():
    ap = argparse.ArgumentParser(description="SOVA MCP bridge (stdio ↔ HTTP)")
    ap.add_argument("url", help="SOVA MCP address, e.g. http://server:8095/mcp")
    ap.add_argument("--key", default=os.environ.get("SOVA_KEY", ""), help="access key (or SOVA_KEY)")
    ap.add_argument("--timeout", type=float, default=120)
    a = ap.parse_args()
    for st in (sys.stdin, sys.stdout):
        try:
            st.reconfigure(encoding="utf-8", newline="\n")
        except (AttributeError, ValueError):
            pass
    if not a.key:
        sys.stderr.write("SOVA MCP bridge: no access key (SOVA_KEY or --key).\n")
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
               "Authorization": "Bearer " + a.key.strip()}
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            out({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}})
            continue
        ids = [m.get("id") for m in (msg if isinstance(msg, list) else [msg]) if isinstance(m, dict) and "id" in m]
        try:
            req = urllib.request.Request(a.url, data=line.encode("utf-8"), headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=a.timeout) as r:
                body = r.read()
            if body.strip():
                out(json.loads(body))
        except urllib.error.HTTPError as e:
            text = e.read().decode("utf-8", "replace")
            try:
                reason = json.loads(text).get("error") or text
            except ValueError:
                reason = text
            if isinstance(reason, dict):     # already a JSON-RPC error (e.g. parse error)
                reason = reason.get("message")
            fail(ids, f"SOVA answered {e.code}: {reason}")
        except (urllib.error.URLError, OSError, ValueError) as e:
            fail(ids, f"SOVA is not reachable at {a.url} ({getattr(e, 'reason', e)}).")


def out(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def fail(ids, text):
    sys.stderr.write("SOVA MCP bridge: " + text + "\n")
    for i in ids:
        out({"jsonrpc": "2.0", "id": i, "error": {"code": -32000, "message": text}})


if __name__ == "__main__":
    main()
