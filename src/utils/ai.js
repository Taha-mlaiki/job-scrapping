// --- AI Configuration ---

const myProfile = `
--- Profile ---
Taha Mlaiki — Full-Stack Web Developer (Junior / Entry-Level)
Currently a web development student at Youcode (UM6P), graduating 2026.
Practical experience from two internships and multiple full-stack projects using modern web technologies.

--- Summary ---
Motivated full-stack developer specialized in building complete web applications.
Strong knowledge of React, Next.js, Node.js (Express), Laravel (PHP), Prisma, MongoDB, and SQL databases.
I love developing complete solutions — from frontend UI to backend logic and database design.
Fast learner, eager to grow, and ready to contribute to any real-world project.

--- Tech Stack ---
- Frontend: React, Next.js, TailwindCSS, ShadCN UI
- Backend: Node.js (Express), Laravel (PHP), Prisma
- Databases: MongoDB, PostgreSQL, MySQL
- Tools & DevOps: Docker, Jenkins, Vercel, Git, GitHub
- Other: Zod, REST APIs, TypeScript (learning)
- Familiar with NestJS and Django
- Languages: JavaScript, TypeScript, PHP

--- Projects ---
- **CarePortal:** Appointment management app (Next.js / Prisma / MongoDB)
- **Taskmate:** Trello clone (Next.js / React / Tailwind)
- **MarketNest:** E-commerce site (Next.js / Django integration)

--- What I Am Looking For ---
- Roles: **Full-Stack Developer**, **Front-End Developer**, **Back-End Developer**, or **Web Developer**
- Stack: React, Next.js, Laravel, Node.js, Express, MongoDB, PostgreSQL, MySQL, Docker, Jenkins, Vercel, Prisma
- I’m open to all locations (remote / hybrid / on-site).
- I’m applying even if the job asks for more experience — I reach out to learn about potential junior openings.
`;


const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const AI_MODEL = "anthropic/claude-3-haiku";

/**
 * Uses OpenRouter AI to check if a job description matches a profile.
 * @param {string} jobDescription - The job description text.
 * @returns {Promise<object|null>} - Object {match, reason, email, motivation} or null on error.
 */
export async function checkJobWithAI(jobDescription) {
  if (!OPENROUTER_API_KEY) {
    console.error("OPENROUTER_API_KEY is not set. Skipping AI check.");
    return null;
  }

  const truncatedDesc = jobDescription.substring(0, 3000);

  // --- Updated Prompt: Strict full-stack web filter ---
  const systemPrompt = `
You are an expert technical recruiter specialized in **full-stack web development** roles.
You will receive a developer profile and a job description.
Your task is to decide if this job is a real **web development role** that fits or interests the candidate.
Return ONLY a valid JSON object with "match", "reason", "email", "motivation".

--- Developer Profile ---
${myProfile}
---

--- Decision Rules (smart filtering) ---
1) ✅ **Accept only Full-Stack or Web Developer roles:**
   - Accept if the job clearly focuses on **web development** using modern web technologies (React, Next.js, Node.js, Express, Laravel, PHP, MongoDB, PostgreSQL, MySQL, Docker, Jenkins, Vercel, Prisma, Tailwind, etc.).
   - Accept Front-End Developer, Back-End Developer, or Full-Stack Developer positions.
   - Accept even if the job asks for 2–3 years of experience (candidate will still apply to connect).

2) ❌ **Reject non-web or unrelated fields immediately:**
   - Reject if the job is mainly about **Data Engineer**, **Data Analyst**, **Machine Learning**, **DevOps-only**, **Embedded**, **QA Tester**, **Cybersecurity**, **Software Engineer (non-web)**, **Marketing**, **SEO**, **Design**, **Project Management**, or **Product Owner**.

3) ⚙️ **Tech Match (main condition):**
   - “YES” if job mentions any of: Next.js, React, Node.js, Express, Laravel, PHP, Prisma, MongoDB, PostgreSQL, MySQL, Docker, Jenkins, Vercel.
   - Treat “React” as matching “Next.js” and “Node.js” as matching “Express/NestJS”.
   - If job uses similar modern web tech, also “YES”.

4) 🚫 **Hard rejection techs:**
   - “NO” if the main stack is **Java**, **C#**, **.NET**, or **Ruby** (Laravel / PHP is acceptable).

5) 🌍 **Location:**
   - Ignore location; it doesn’t affect the match.

6) 🧠 **Learnability:**
   - If job uses an unfamiliar but easy-to-learn web library or tool (e.g., Docker, CI/CD, API Gateway, simple AWS), still say “YES”.

--- Output ---
Return ONLY a valid JSON object like this:
{
  "match": "YES" or "NO",
  "reason": "One short sentence explaining why.",
  "email": "First email found in job description or 'null' if none.",
  "motivation": "Short motivation letter (3–5 sentences, same language as job posting)."
}

--- Writing Style ---
- "reason": clear and concise (“This is a full-stack developer role using React and Node.js which aligns with your profile.”)
- "motivation": highlight passion for web development, eagerness to learn, and availability.
- Output JSON only, no commentary.
`;

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost",
        "X-Title": "My Job Scraper"
      },
      body: JSON.stringify({
        model: AI_MODEL,
        messages: [
          { "role": "system", "content": systemPrompt },
          { "role": "user", "content": truncatedDesc }
        ]
      })
    });

    if (!response.ok) {
      console.error(`AI API error! Status: ${response.status}`);
      const errData = await response.text();
      console.error("Error details:", errData);
      return null;
    }

    const data = await response.json();
    const aiResponseContent = data.choices[0].message.content;

    try {
      const parsedResponse = JSON.parse(aiResponseContent);
      return {
        match: parsedResponse.match || "NO",
        reason: parsedResponse.reason || "No reason provided.",
        email: parsedResponse.email === "null" ? null : parsedResponse.email,
        motivation: parsedResponse.motivation === "null" ? null : parsedResponse.motivation
      };
    } catch (parseErr) {
      console.error("Error parsing AI JSON response:", parseErr.message);
      console.log("Raw AI response:", aiResponseContent);
      return null;
    }

  } catch (err) {
    console.error("Error calling OpenRouter:", err.message);
    return null;
  }
}
