from google.adk.agents import Agent

root_agent = Agent(
    name="{{APP_NAME}}_agent",
    model="gemini-2.5-pro",
    instruction="Coordinate tasks safely and verify outputs for {{APP_NAME}}.",
)
