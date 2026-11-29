"""Delegate to the existing agentready_gateway CLI implementation."""
from agentready_gateway.__main__ import main

if __name__ == "__main__":
    raise SystemExit(main())
