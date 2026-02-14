import { NextRequest, NextResponse } from "next/server";

const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

type ParsedTransaction = {
  date: string; // YYYY-MM-DD
  amount: number;
  merchant: string;
  flow: "income" | "expense";
  comment?: string;
};

function todayYYYYMMDD(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "OpenAI API key is not configured. Add OPENAI_API_KEY to .env.local." },
      { status: 500 }
    );
  }

  let body: { text?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) {
    return NextResponse.json({ error: "Missing or empty 'text' in request body." }, { status: 400 });
  }

  const today = todayYYYYMMDD();

  const systemPrompt = `You are a helper that extracts transaction details from a short user message. Today's date is ${today}.

Rules:
- Reply with ONLY a single JSON object, no other text or markdown.
- Use this exact shape: {"date":"YYYY-MM-DD","amount":number,"merchant":"string","flow":"income" or "expense","comment":"optional string"}
- date: must be YYYY-MM-DD. Infer from relative phrases like "yesterday", "last week", "this morning" using today ${today}.
- amount: positive number (e.g. 30 for "$30" or "30 dollars").
- merchant: short name for who/what (e.g. "Chipotle", "Mom", "Coffee shop").
- flow: "income" if the user says they received/got money, "expense" otherwise (spent, paid, bought, etc.).
- comment: optional; use the user's words if they add a note, or leave empty.`;

  const userMessage = `Extract transaction: "${text}"`;

  try {
    const res = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        temperature: 0.2,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      if (res.status === 401) {
        return NextResponse.json(
          { error: "Invalid API key. Check OPENAI_API_KEY in .env.local." },
          { status: 502 }
        );
      }
      if (res.status === 429) {
        return NextResponse.json(
          { error: "Rate limit or no credits. Add API credits at platform.openai.com." },
          { status: 502 }
        );
      }
      return NextResponse.json(
        { error: `OpenAI error: ${res.status}. ${errBody.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      return NextResponse.json({ error: "No response from OpenAI." }, { status: 502 });
    }

    // Strip markdown code block if present
    const rawJson = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;

    const date = typeof parsed.date === "string" ? parsed.date : "";
    const amount = typeof parsed.amount === "number" ? parsed.amount : Number(parsed.amount);
    const merchant = typeof parsed.merchant === "string" ? parsed.merchant : String(parsed.merchant ?? "");
    const flow = parsed.flow === "income" ? "income" : "expense";
    const comment = typeof parsed.comment === "string" ? parsed.comment : "";

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "Could not parse a valid date (YYYY-MM-DD)." }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: "Could not parse a valid positive amount." }, { status: 400 });
    }
    if (!merchant.trim()) {
      return NextResponse.json({ error: "Could not parse a merchant/description." }, { status: 400 });
    }

    const result: ParsedTransaction = {
      date,
      amount,
      merchant: merchant.trim(),
      flow,
      ...(comment.trim() ? { comment: comment.trim() } : {}),
    };

    return NextResponse.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to parse: ${message}` },
      { status: 500 }
    );
  }
}
