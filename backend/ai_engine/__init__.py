"""Cyiper's independent AI execution service."""
import os
# Conversation tracing would violate the platform's session-only chat policy.
os.environ["LANGSMITH_TRACING"] = "false"
os.environ["LANGCHAIN_TRACING_V2"] = "false"
