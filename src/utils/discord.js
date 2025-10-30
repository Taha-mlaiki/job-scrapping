// Load the webhook URL from .env
const DISCORD_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;

/**
 * Sends a rich embed message to Discord via webhook.
 * @param {string} title - The job title
 * @param {string} url - The job URL
 * @param {string} description - The job description
 * @param {object} aiResponse - The AI's response {reason, email}
 */
export async function sendDiscordAlert(title, url, description, aiResponse) {
  if (!DISCORD_WEBHOOK_URL) {
    console.warn("DISCORD_WEBHOOK_URL is not set. Skipping Discord alert.");
    return;
  }

  const shortDescription = description.substring(0, 500) + (description.length > 500 ? "..." : "");

  // Create the "fields" for the embed
  const fields = [
    {
      name: "AI Reason",
      value: aiResponse.reason || "No reason provided.",
      inline: false,
    },
  ];

  // Only add the Email field if the AI found one
  if (aiResponse.email) {
    fields.push({
      name: "Email Found",
      value: aiResponse.email,
      inline: true,
    });
  }
  if(aiResponse.motivation){
    fields.push({
      name: "Lettre de motivation",
      value: aiResponse.motivation,
      inline: false,
    });
  }

  const payload = {
    username: "Job Bot",
    avatar_url: "https://i.imgur.com/4M34hi2.png",
    embeds: [
      {
        title: title,
        url: url,
        description: shortDescription,
        email: aiResponse.email,
        color: 5814783, // Green color
        fields: fields,
        timestamp: new Date().toISOString(),
        footer: {
          text: "Powered by Your AI Scraper",
        },
      },
    ],
  };

  try {
    const response = await fetch(DISCORD_WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      console.error(`Error sending Discord alert! Status: ${response.status}`);
      console.error(await response.text());
    } else {
      console.log("+++ Successfully sent alert to Discord.");
    }
  } catch (err) {
    console.error("Error sending Discord request:", err.message);
  }
}