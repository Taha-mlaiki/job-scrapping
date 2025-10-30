
/**
 * Sends a formatted error message to a Discord webhook.
 */
export async function sendErrorToDiscord(error ,requestInfo) {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL_ERROR_BOT;

  if (!webhookUrl) {
    console.error('DISCORD_WEBHOOK_URL is not set. Cannot send error to Discord.');
    return;
  }

  // Using "embeds" gives you a much richer format in Discord
  const embed = {
    title: '🚨 Proxy Error Detected!',
    description: `An error occurred in the proxy service.`,
    color: 15548997, // This is a hex code for red
    fields: [
      {
        name: 'Request Info',
        value: `\`\`\`${requestInfo}\`\`\``,
      },
      {
        name: 'Error Message',
        value: `\`\`\`${error.message}\`\`\``,
      },
      {
        name: 'Stack Trace',
        // Discord has a limit of 1024 chars for embed fields
        value: `\`\`\`${error.stack ? error.stack.substring(0, 1000) : 'N/A'}\`\`\``,
      },
    ],
    timestamp: new Date().toISOString(),
  };

  try {
    const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            username: 'Proxy Error Bot',
            embeds: [embed],
        }),
    });

    if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.error('Failed to send error to Discord:', res.status, text);
    }
  } catch (discordError) {
    // Log an error if we can't even send the message to Discord
    console.error('Error sending message to Discord:', discordError);
  }
}