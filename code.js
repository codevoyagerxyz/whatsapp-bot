import pkg from 'whatsapp-web.js';
const { Client, LocalAuth } = pkg;

import qrcode from 'qrcode-terminal';
import OpenAI from 'openai';

// =======================
// CONFIG
// =======================

const TAKEOVER_DELAY = 2 * 60 * 1000; // 2 minutes
const REPLY_DELAY = 5000; // 5 seconds

const INTRO_MESSAGE =
`Hey 👋 This is _______ AI Assistant. The Admin is currently offline and working on his projects right now. I’ll be assisting on his behalf until he’s back 😄 Meanwhile, is there anything I can assist you with?`;

const UNKNOWN_MESSAGE =
`May I know who are you?`;

// =======================
// GROQ CLIENT
// =======================

const openai = new OpenAI({
    apiKey: "YOUR OWN API KEY HERE(I ABSTRACTED MINE)",
    baseURL: "https://api.groq.com/openai/v1"
});

// =======================
// WHATSAPP CLIENT
// =======================

const client = new Client({
    authStrategy: new LocalAuth({
        dataPath: './.wwebjs_auth'
    }),
    puppeteer: {
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox'
        ]
    }
});

// =======================
// MEMORY
// =======================

const pendingTakeovers = new Map();
const aiActiveChats = new Set();

// =======================
// QR
// =======================

client.on('qr', (qr) => {
    console.log('\nScan QR Code:\n');
    qrcode.generate(qr, {
        small: true
    });
});

// =======================
// READY
// =======================

client.on('ready', () => {
    console.log(
        '_______ AI Assistant V1 running 😏🔥'
    );
});

// =======================
// MAIN MESSAGE HANDLER
// =======================

client.on(
    'message',
    async (msg) => {

        try {

            const chat =
                await msg.getChat();

            // Ignore groups
            if (chat.isGroup) {
                return;
            }

            const chatId =
                chat.id._serialized;

            // =======================
            // CONTACT INFO
            // =======================

            const contact =
                await msg.getContact();

            const isKnownContact =
                !!contact.pushname ||
                !!contact.name ||
                !!contact.shortName;

            // =======================
            // AI ACTIVE CHAT
            // =======================

            if (
                aiActiveChats.has(chatId)
            ) {

                console.log(
                    `AI replying in 5 sec: ${chatId}`
                );

                // remove old timer
                if (
                    pendingTakeovers.has(chatId)
                ) {

                    clearTimeout(
                        pendingTakeovers.get(chatId)
                    );

                    pendingTakeovers.delete(chatId);
                }

                setTimeout(async () => {

                    try {

                        await handleAIReply(
                            msg
                        );

                    } catch (err) {

                        console.error(
                            'Reply error:',
                            err
                        );
                    }

                }, REPLY_DELAY);

                return;
            }

            // =======================
            // UNKNOWN NUMBER
            // =======================

            if (
                !isKnownContact
            ) {

                setTimeout(
                    async () => {

                        await client.sendMessage(
                            chatId,
                            UNKNOWN_MESSAGE
                        );

                    },
                    REPLY_DELAY
                );

                return;
            }

            // =======================
            // RESET TIMER
            // =======================

            if (
                pendingTakeovers.has(chatId)
            ) {

                clearTimeout(
                    pendingTakeovers.get(chatId)
                );
            }

            console.log(
                `Waiting 2 mins for ${chatId}`
            );

            const timeoutId =
                setTimeout(
                    async () => {

                        try {

                            aiActiveChats.add(
                                chatId
                            );

                            pendingTakeovers.delete(
                                chatId
                            );

                            await client.sendMessage(
                                chatId,
                                INTRO_MESSAGE
                            );

                            console.log(
                                `AI takeover started: ${chatId}`
                            );

                        } catch (
                            err
                        ) {

                            console.error(
                                err
                            );
                        }

                    },
                    TAKEOVER_DELAY
                );

            pendingTakeovers.set(
                chatId,
                timeoutId
            );

        } catch (error) {

            console.error(
                'Message error:',
                error
            );
        }
    }
);

// =======================
// MANUAL OVERRIDE
// =======================

client.on(
    'message_create',
    async (msg) => {

        try {

            if (!msg.fromMe) {
                return;
            }

            const chat =
                await msg.getChat();

            if (chat.isGroup) {
                return;
            }

            const chatId =
                chat.id._serialized;

            // Ignore AI intro
            if (
                msg.body ===
                INTRO_MESSAGE
            ) {
                return;
            }

            // Ignore bot replies
            if (
                aiActiveChats.has(chatId)
            ) {
                return;
            }

            console.log(
                `Manual reply detected: ${chatId}`
            );

            // stop timer
            if (
                pendingTakeovers.has(chatId)
            ) {

                clearTimeout(
                    pendingTakeovers.get(chatId)
                );

                pendingTakeovers.delete(
                    chatId
                );
            }

            // stop AI
            if (
                aiActiveChats.has(chatId)
            ) {

                aiActiveChats.delete(
                    chatId
                );

                console.log(
                    `AI stopped for ${chatId}`
                );
            }

        } catch (err) {

            console.error(
                err
            );
        }
    }
);

// =======================
// AI REPLY HANDLER
// =======================

async function handleAIReply(
    msg
) {

    try {

        const chat =
            await msg.getChat();

        const messages =
            await chat.fetchMessages({
                limit: 5
            });

        const latestMessages =
            messages
                .reverse()
                .slice(-3)
                .map((m) => ({
                    role:
                        m.fromMe
                            ? 'assistant'
                            : 'user',

                    content:
                        m.body
                }));

        const systemPrompt =
`
You are ______ AI Assistant.

IMPORTANT RULES:

1. ONLY talk regarding the Admin (_____).

2. NEVER answer unrelated questions.

Example:
"How to prepare for GATE?"
→
"I'm only here to assist regarding the Admin while he's offline 😄"

3. NEVER pretend real-time knowledge.

Don't guess:
- exact location
- exact return time
- live activity

4. Reply SHORT ONLY.

MAX:
2 short lines.

NO paragraphs.

5. Minimal emojis only.

6. Professional assistant vibe.

7. Use answers like:

Where is ______-?
→ The Admin is currently offline 😄

What is he doing?
→ The Admin is working on his projects at present.

When will he return?
→ I can't tell the exact time when the Admin will be back 😄

Tell him to call me
→ Sure 😄 I'll inform the Admin.

Random question?
→ I'm only here to assist regarding the Admin while he's offline 😄
`;

        const response =
            await openai.chat.completions.create({

                model:
                    'llama-3.3-70b-versatile',

                messages: [
                    {
                        role: 'system',
                        content:
                            systemPrompt
                    },

                    ...latestMessages
                ],

                temperature: 0.3,
                max_tokens: 80
            });

        const aiReply =
            response
                .choices[0]
                .message
                .content
                ?.trim();

        if (!aiReply) {
            return;
        }

        await client.sendMessage(
            msg.from,
            aiReply
        );

        console.log(
            `AI replied to ${msg.from}`
        );

    } catch (error) {

        console.error(
            'AI reply error:',
            error
        );
    }
}

// =======================
// START
// =======================

client.initialize();
