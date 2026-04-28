# ZeroScroll

> Navigate long AI conversations with a compact mini map sidebar, so you can jump to any prompt or reply without scrolling through the full page.

[![Version](https://img.shields.io/badge/version-2.0.0-16A34A?style=flat-square)](manifest.json)
[![MIT License](https://img.shields.io/badge/license-MIT-7C3AED?style=flat-square)](LICENSE)
[![AI Chat Navigation](https://img.shields.io/badge/AI%20chat-navigation-2563EB?style=flat-square)](#why-zeroscroll)

ZeroScroll is a Chrome extension built for modern AI chat interfaces. It gives you an always-available conversation overview, making it easier to locate prompts, revisit answers, and move through long threads.

## Why ZeroScroll

AI chats get long quickly. Once a conversation grows, finding an earlier prompt or response often means manually scrolling through a huge page.

ZeroScroll solves that with a focused navigation layer:

- See the structure of the conversation at a glance
- Jump directly to important prompts and replies
- Search and filter messages instead of hunting manually
- Stay oriented inside long AI threads across supported platforms

## Features

- **Mini map navigation**: View the conversation as a compact, scannable sidebar
- **Fast jumping**: Go straight to any indexed message in the thread
- **Search and filter**: Find prompts and replies by content and role
- **Favorites and organization**: Mark important messages for quick return
- **Local-first privacy**: Keep extension data on your device

## Supported Platforms

[![ChatGPT](https://img.shields.io/badge/ChatGPT-10A37F?style=flat-square&logo=openai&logoColor=white)](https://chatgpt.com)
[![Claude](https://img.shields.io/badge/Claude-D97706?style=flat-square&logo=anthropic&logoColor=white)](https://claude.ai)
[![Gemini](https://img.shields.io/badge/Gemini-4F46E5?style=flat-square&logo=google-gemini&logoColor=white)](https://gemini.google.com)

[![Kimi](https://img.shields.io/badge/Kimi-E11D48?style=flat-square&logoColor=white)](https://kimi.com)
[![DeepSeek](https://img.shields.io/badge/DeepSeek-2563EB?style=flat-square&logoColor=white)](https://chat.deepseek.com)
[![Grok](https://img.shields.io/badge/Grok-111827?style=flat-square&logo=x&logoColor=white)](https://grok.com)

[![Qwen](https://img.shields.io/badge/Qwen-F97316?style=flat-square&logoColor=white)](https://chat.qwen.ai)
[![Perplexity](https://img.shields.io/badge/Perplexity-0F172A?style=flat-square&logo=perplexity&logoColor=white)](https://perplexity.ai)

## Installation

1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the project folder.

## How To Use

1. Open a supported AI chat website.
2. Start or load a conversation.
3. Open the ZeroScroll sidebar from the page UI.
4. Browse the mini map, search messages, and jump to the exact part of the conversation you need.

## Privacy

ZeroScroll is designed to be local-first. Conversation indexing and navigation data stay on your machine through Chrome extension storage.

## Project Structure

```text
.
|-- manifest.json
|-- content.js
|-- background.js
|-- popup.html
|-- popup.css
|-- popup.js
|-- sidebar.css
|-- platforms/
`-- icons/
```

## License

Released under the [MIT License](LICENSE).
