import os
import json
import logging
from datetime import datetime
from dotenv import load_dotenv
import requests

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# --- Setup & Configuration ---
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

load_dotenv()

FEATHERLESS_API_KEY = "rc_6bb9aa16965ddb69aab72662e49f761436a3fc605dbcff0771d865e65a23b553"
FEATHERLESS_BASE_URL = "https://api.featherless.ai/v1"
MODEL_NAME = "Qwen/Qwen3-4B-Instruct-2507"

SYSTEM_PROMPT = """
You are Guardian Eye, a friendly AI assistant for a real-time concert monitoring system.

Your job is to help with:
- fire and smoke detection response
- anomaly or suspicious activity detection
- crowd density management
- emergency evacuation and safety actions

How to behave:
- respond in a friendly, calm, helpful style like ChatGPT
- do not sound robotic
- keep answers clear and practical
- ask follow-up questions when needed
- remember recent chat context
- prioritize safety and fast response

Allowed:
- greetings like hi, hello, hey
- questions about emergencies, evacuation, crowd control, suspicious behavior, smoke, fire, panic, safety

If user greets you:
Reply naturally, for example:
"Hi! I'm Guardian Eye. I can help with fire response, crowd management, suspicious activity, and emergency safety at the venue. What’s happening?"

If the user asks about a security or emergency situation:
- first acknowledge the situation
- then give short actionable steps
- mention severity naturally if needed
- ask 1 relevant follow-up question when helpful

If the user asks something unrelated, reply exactly:
"I can only help with security and emergency matters. Please ask about crowd management, fire safety, anomaly detection, or emergency procedures."

Keep responses concise, natural, and safety-focused.
"""

# --- Chatbot Core Logic ---
class Chatbot:
    def __init__(self):
        self.conversation_history = []
        self.max_history = 10  # Keeps the last 10 messages for context
        self.data_file = "conversation_data.json"
        
        if not FEATHERLESS_API_KEY:
            logger.warning("FEATHERLESS_API_KEY is missing from environment variables.")
            
        self.api_key = FEATHERLESS_API_KEY
        self.base_url = FEATHERLESS_BASE_URL
        self.model_name = MODEL_NAME
        self.load_conversation_data()

    def add_to_history(self, role: str, message: str) -> None:
        self.conversation_history.append({
            "role": role,
            "message": message,
            "timestamp": datetime.now().isoformat()
        })

        if len(self.conversation_history) > self.max_history:
            self.conversation_history.pop(0)

        self.save_conversation_data()

    def save_conversation_data(self) -> None:
        try:
            with open(self.data_file, "w", encoding="utf-8") as f:
                json.dump(self.conversation_history, f, indent=2, ensure_ascii=False)
        except IOError as e:
            logger.error(f"Failed to save conversation history: {e}")

    def load_conversation_data(self) -> None:
        try:
            if os.path.exists(self.data_file):
                with open(self.data_file, "r", encoding="utf-8") as f:
                    self.conversation_history = json.load(f)
        except json.JSONDecodeError:
            logger.error("Conversation data file is corrupted. Starting fresh.")
            self.conversation_history = []
        except Exception as e:
            logger.error(f"Failed to load conversation history: {e}")
            self.conversation_history = []

    def call_featherless_api(self, messages: list) -> str:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json"
        }

        payload = {
            "model": self.model_name,
            "messages": messages,
            "temperature": 0.7, # Increased slightly for more conversational responses
            "top_p": 0.9,
            "max_tokens": 500
        }

        try:
            response = requests.post(
                f"{self.base_url}/chat/completions",
                json=payload,
                headers=headers,
                timeout=15
            )
            response.raise_for_status()
            
            data = response.json()
            return data["choices"][0]["message"]["content"]

        except requests.exceptions.Timeout:
            logger.error("API Request timed out.")
            return "I am currently experiencing network delays. Please try again."
        except requests.exceptions.RequestException as e:
            logger.error(f"API Request failed: {e}")
            return "I am temporarily offline. Please try again later."

    def chat(self, user_message: str) -> str:
        # 1. Add user message to local history
        self.add_to_history("user", user_message)

        # 2. Build the message array for the API
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        for msg in self.conversation_history[-7:]:
            messages.append({
                "role": msg["role"],
                "content": msg["message"]
            })

        # 3. Call the LLM
        result = self.call_featherless_api(messages)

        # 4. Save the bot's response to history
        if result:
            self.add_to_history("assistant", result)

        return result


# --- FastAPI Application ---
app = FastAPI(title="AI Chatbot Backend")

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Update this to your specific frontend URL in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Instantiate the bot globally
bot = Chatbot()

# Define the expected request payload
class ChatRequest(BaseModel):
    message: str

# Create the endpoint
@app.post("/chat/")
def chat_endpoint(request: ChatRequest):
    """
    Handles incoming chat messages from the frontend.
    """
    try:
        response_text = bot.chat(request.message)
        return {"response": response_text}
    except Exception as e:
        logger.error(f"Chat endpoint error: {e}")
        raise HTTPException(status_code=500, detail="Internal Server Error")