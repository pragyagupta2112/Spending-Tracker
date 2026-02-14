"use client";

import React, { useEffect, useMemo, useState } from "react";

// Web Speech API types (not in all TS libs)
interface SpeechRecognitionEventMap {
  result: SpeechRecognitionEvent;
  end: Event;
  start: Event;
  error: Event;
}
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
}
interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}
interface SpeechRecognitionResultList {
  length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionResult {
  length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
  isFinal: boolean;
}
interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}
declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
  }
}

type TxType = "one-time" | "recurring";
type Flow = "expense" | "income";

type Transaction = {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  merchant: string;
  comment: string;
  txType: TxType;
  flow: Flow;
  createdAt: number;
};

const STORAGE_KEY = "spending-tracker:transactions:v2";
const ALL_MONTHS = "ALL";

function formatCurrency(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(n);
}

function todayYYYYMMDD() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function monthFromDate(dateYYYYMMDD: string) {
  return dateYYYYMMDD?.slice(0, 7) || "";
}

function nextMonth(monthYYYYMM: string) {
  // "2026-02" -> "2026-03"
  if (!monthYYYYMM || monthYYYYMM.length !== 7) return "";
  const [y, m] = monthYYYYMM.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  d.setMonth(d.getMonth() + 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}

function monthLabel(monthYYYYMM: string) {
  // "2026-02" -> "Feb 2026"
  if (!monthYYYYMM) return "";
  const [y, m] = monthYYYYMM.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleString("en-US", { month: "short", year: "numeric" });
}

function safeParseTransactions(raw: string | null): Transaction[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((t: any) => ({
        id: String(t.id ?? crypto.randomUUID()),
        date: String(t.date ?? ""),
        amount: Number(t.amount ?? 0),
        merchant: String(t.merchant ?? ""),
        comment: String(t.comment ?? ""),
        txType: (t.txType === "recurring" ? "recurring" : "one-time") as TxType,
        flow: (t.flow === "income" ? "income" : "expense") as Flow,
        createdAt: Number(t.createdAt ?? Date.now()),
      }))
      .filter((t) => t.date && !Number.isNaN(t.amount));
  } catch {
    return [];
  }
}

function sumIncomeExpense(items: Transaction[]) {
  const income = items.filter((t) => t.flow === "income").reduce((s, t) => s + t.amount, 0);
  const expense = items.filter((t) => t.flow === "expense").reduce((s, t) => s + t.amount, 0);
  return { income, expense, net: income - expense };
}

const iconClass = "w-4 h-4 shrink-0";

function EditIcon() {
  return (
    <svg className={iconClass} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className={iconClass} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
    </svg>
  );
}

export default function Home() {
  // ---- Add form state ----
  const [date, setDate] = useState<string>(todayYYYYMMDD());
  const [amount, setAmount] = useState<string>("");
  const [merchant, setMerchant] = useState<string>("");
  const [comment, setComment] = useState<string>("");
  const [txType, setTxType] = useState<TxType>("one-time");
  const [flow, setFlow] = useState<Flow>("expense");

  // ---- Data ----
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  // ---- Filters ----
  const [selectedMonth, setSelectedMonth] = useState<string>(() => monthFromDate(todayYYYYMMDD())); // or ALL
  const [flowFilter, setFlowFilter] = useState<"all" | Flow>("all");

  // ---- Quick add (natural language) ----
  const [quickAddText, setQuickAddText] = useState("");
  const [quickAddLoading, setQuickAddLoading] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);

  // ---- Editing ----
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState<string>("");
  const [editAmount, setEditAmount] = useState<string>("");
  const [editMerchant, setEditMerchant] = useState<string>("");
  const [editComment, setEditComment] = useState<string>("");
  const [editTxType, setEditTxType] = useState<TxType>("one-time");
  const [editFlow, setEditFlow] = useState<Flow>("expense");

  // ---- Load / Save ----
  useEffect(() => {
    const saved = safeParseTransactions(localStorage.getItem(STORAGE_KEY));
    setTransactions(saved);

    if (saved.length > 0) {
      const months = Array.from(new Set(saved.map((t) => monthFromDate(t.date)))).filter(Boolean);
      months.sort((a, b) => (a > b ? -1 : 1)); // newest first
      if (months[0]) setSelectedMonth(months[0]);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  }, [transactions]);

  // ---- Month dropdown options ----
  const availableMonths = useMemo(() => {
    const months = Array.from(new Set(transactions.map((t) => monthFromDate(t.date)))).filter(Boolean);
    months.sort((a, b) => (a > b ? -1 : 1)); // newest first
    return months;
  }, [transactions]);

  // ---- Helpers: sorted all transactions (date asc for carryover math) ----
  const allSortedAsc = useMemo(() => {
    return [...transactions].sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.createdAt - b.createdAt;
    });
  }, [transactions]);

  // ---- Month filtering ----
  // When "All months" is selected: show full timeline. When a specific month (YYYY-MM) is selected:
  // - Totals (income, spending, net) reflect ONLY that month.
  // - Starting balance is the net of all previous months (carryover).
  const transactionsForSelectedMonth = useMemo(() => {
    if (selectedMonth === ALL_MONTHS) return allSortedAsc;
    return allSortedAsc.filter((t) => monthFromDate(t.date) === selectedMonth);
  }, [allSortedAsc, selectedMonth]);

  // ---- Starting balance for selected month (previous months' net; only used in single-month view) ----
  const startingBalanceForSelectedMonth = useMemo(() => {
    if (selectedMonth === ALL_MONTHS) return 0;
    const prev = allSortedAsc.filter((t) => monthFromDate(t.date) < selectedMonth);
    const { net } = sumIncomeExpense(prev);
    return net;
  }, [allSortedAsc, selectedMonth]);

  // ---- Filtered transactions (month + flow filter); drives list and totals ----
  const filteredTransactions = useMemo(() => {
    return transactionsForSelectedMonth.filter((t) =>
      flowFilter === "all" ? true : t.flow === flowFilter
    );
  }, [transactionsForSelectedMonth, flowFilter]);

  // ---- Totals: when single month selected = that month only; when All months = all data ----
  const totals = useMemo(() => sumIncomeExpense(filteredTransactions), [filteredTransactions]);

  // ---- Grouped view (for ALL months) ----
  const groupedByMonth = useMemo(() => {
    // returns months in ascending order
    const map = new Map<string, Transaction[]>();
    for (const t of allSortedAsc) {
      if (flowFilter !== "all" && t.flow !== flowFilter) continue;
      const m = monthFromDate(t.date);
      if (!m) continue;
      if (!map.has(m)) map.set(m, []);
      map.get(m)!.push(t);
    }
    const monthsAsc = Array.from(map.keys()).sort((a, b) => (a < b ? -1 : 1));
    return monthsAsc.map((m) => ({ month: m, items: map.get(m)! }));
  }, [allSortedAsc, flowFilter]);

  function resetAddForm() {
    setAmount("");
    setMerchant("");
    setComment("");
    setTxType("one-time");
    setFlow("expense");
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const parsedAmount = Number(amount);

    if (!date) return alert("Please pick a date.");
    if (!amount || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return alert("Please enter a valid amount > 0.");
    }
    if (!merchant.trim()) return alert("Please enter a merchant/description.");

    const newTx: Transaction = {
      id: crypto.randomUUID(),
      date,
      amount: parsedAmount,
      merchant: merchant.trim(),
      comment: comment.trim(),
      txType,
      flow,
      createdAt: Date.now(),
    };

    setTransactions((prev) => [...prev, newTx]); // keep asc ordering simple; we sort for display anyway
    if (selectedMonth !== ALL_MONTHS) setSelectedMonth(monthFromDate(date));
    resetAddForm();
  }

  function startEdit(tx: Transaction) {
    setEditingId(tx.id);
    setEditDate(tx.date);
    setEditAmount(String(tx.amount));
    setEditMerchant(tx.merchant);
    setEditComment(tx.comment);
    setEditTxType(tx.txType);
    setEditFlow(tx.flow);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDate("");
    setEditAmount("");
    setEditMerchant("");
    setEditComment("");
    setEditTxType("one-time");
    setEditFlow("expense");
  }

  function saveEdit(id: string) {
    const parsedAmount = Number(editAmount);

    if (!editDate) return alert("Please pick a date.");
    if (!editAmount || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      return alert("Please enter a valid amount > 0.");
    }
    if (!editMerchant.trim()) return alert("Please enter a merchant/description.");

    setTransactions((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              date: editDate,
              amount: parsedAmount,
              merchant: editMerchant.trim(),
              comment: editComment.trim(),
              txType: editTxType,
              flow: editFlow,
            }
          : t
      )
    );

    if (selectedMonth !== ALL_MONTHS) setSelectedMonth(monthFromDate(editDate));
    cancelEdit();
  }

  async function addTransactionFromText(text: string): Promise<boolean> {
    const trimmed = text.trim();
    if (!trimmed) return false;
    setQuickAddError(null);
    setQuickAddLoading(true);
    try {
      const res = await fetch("/api/parse-transaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuickAddError(data?.error ?? "Could not parse. Try again.");
        return false;
      }
      const { date: parsedDate, amount: parsedAmount, merchant: parsedMerchant, flow: parsedFlow, comment: parsedComment } = data;
      const newTx: Transaction = {
        id: crypto.randomUUID(),
        date: parsedDate,
        amount: Number(parsedAmount),
        merchant: String(parsedMerchant ?? "").trim(),
        comment: String(parsedComment ?? "").trim(),
        txType: "one-time",
        flow: parsedFlow === "income" ? "income" : "expense",
        createdAt: Date.now(),
      };
      setTransactions((prev) => [...prev, newTx]);
      if (selectedMonth !== ALL_MONTHS) setSelectedMonth(monthFromDate(parsedDate));
      setQuickAddText("");
      return true;
    } catch {
      setQuickAddError("Something went wrong. Try again.");
      return false;
    } finally {
      setQuickAddLoading(false);
    }
  }

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    await addTransactionFromText(quickAddText);
  }

  function handleMicClick() {
    if (quickAddLoading || isListening) return;
    const SpeechRecognitionAPI = typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : undefined;
    if (!SpeechRecognitionAPI) {
      setQuickAddError("Voice input is not supported in this browser. Try Chrome.");
      return;
    }
    setQuickAddError(null);
    const recognition = new SpeechRecognitionAPI();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = "en-US";
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const result = event.results[event.results.length - 1];
      const transcript = result?.[0]?.transcript ?? "";
      if (transcript.trim()) addTransactionFromText(transcript);
    };
    recognition.start();
  }

  function deleteTx(id: string) {
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    if (editingId === id) cancelEdit();
    setDeleteConfirmId(null);
  }

  // ---- Classes for net ----
  const netClass = totals.net >= 0 ? "text-green-700" : "text-red-700";

  return (
    <main className="min-h-screen bg-gray-100 p-8">
      {/* Delete confirmation modal */}
      {deleteConfirmId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
        >
          <div className="bg-white rounded-xl shadow-lg p-5 max-w-sm w-full border border-gray-200">
            <h2 id="delete-confirm-title" className="text-lg font-semibold text-gray-800 mb-3">
              Are you sure you want to delete this?
            </h2>
            <p className="text-sm text-gray-600 mb-4">This transaction will be removed permanently.</p>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => deleteTx(deleteConfirmId)}
                className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-2xl mx-auto bg-white p-6 rounded-xl shadow-md">
        <h1 className="text-2xl font-bold mb-2">Spending Tracker</h1>

        {/* Filters */}
        <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm text-gray-600 mb-1">Month</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full border p-2 rounded"
            >
              <option value={ALL_MONTHS}>All months (continuous)</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">Income/Expense</label>
            <select
              value={flowFilter}
              onChange={(e) => setFlowFilter(e.target.value as any)}
              className="w-full border p-2 rounded"
            >
              <option value="all">All</option>
              <option value="expense">Expense only</option>
              <option value="income">Income only</option>
            </select>
          </div>
        </div>

        {/* Totals */}
        <div className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="border rounded-lg p-3 bg-green-50 border-green-200">
            <div className="text-sm text-gray-600">Total Income</div>
            <div className="text-lg font-semibold text-green-700">{formatCurrency(totals.income)}</div>
          </div>
          <div className="border rounded-lg p-3 bg-red-50 border-red-200">
            <div className="text-sm text-gray-600">Total Spending</div>
            <div className="text-lg font-semibold text-red-700">{formatCurrency(totals.expense)}</div>
          </div>
          <div className="border rounded-lg p-3 bg-gray-50 border-gray-200">
            <div className="text-sm text-gray-600">Net</div>
            <div className={`text-lg font-semibold ${netClass}`}>{formatCurrency(totals.net)}</div>
          </div>
        </div>

        {/* Starting balance + carryover (only for specific month) */}
        {selectedMonth !== ALL_MONTHS && (
          <div className="mb-6 border rounded-lg p-3 bg-gray-50 border-gray-200">
            <div className="text-sm text-gray-600">
              Starting balance for {monthLabel(selectedMonth)} (carryover from previous months)
            </div>
            <div className={`text-lg font-semibold ${startingBalanceForSelectedMonth >= 0 ? "text-green-700" : "text-red-700"}`}>
              {formatCurrency(startingBalanceForSelectedMonth)}
            </div>
          </div>
        )}

        {/* Quick add (natural language) */}
        <form onSubmit={handleQuickAdd} className="mb-6">
          <label className="block text-sm text-gray-600 mb-1">Quick add with natural language</label>
          <div className="flex gap-2 flex-wrap">
            <input
              type="text"
              value={quickAddText}
              onChange={(e) => {
                setQuickAddText(e.target.value);
                setQuickAddError(null);
              }}
              placeholder='e.g. Add $30 for dinner at Chipotle yesterday'
              className="flex-1 min-w-[200px] border p-2 rounded"
              disabled={quickAddLoading}
            />
            <button
              type="submit"
              disabled={quickAddLoading || !quickAddText.trim()}
              className="px-4 py-2 rounded bg-black text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {quickAddLoading ? "Adding…" : "Add"}
            </button>
            <button
              type="button"
              onClick={handleMicClick}
              disabled={quickAddLoading}
              className={`p-2.5 rounded border shrink-0 ${isListening ? "bg-red-100 border-red-300 text-red-700" : "border-gray-300 bg-white hover:bg-gray-50 text-gray-700"} disabled:opacity-50 disabled:cursor-not-allowed`}
              title={isListening ? "Listening…" : "Speak to add transaction"}
              aria-label={isListening ? "Listening…" : "Speak to add transaction"}
            >
              <MicIcon />
            </button>
          </div>
          {isListening && (
            <p className="mt-2 text-sm text-gray-600">Listening… say your transaction (e.g. &quot;Spent 30 dollars at Chipotle yesterday&quot;).</p>
          )}
          {quickAddError && (
            <p className="mt-2 text-sm text-red-600" role="alert">
              {quickAddError}
            </p>
          )}
        </form>

        {/* Add Transaction */}
        <form onSubmit={handleAdd} className="space-y-4">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full border p-2 rounded"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="number"
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full border p-2 rounded"
              min="0"
              step="0.01"
            />

            <select
              value={flow}
              onChange={(e) => setFlow(e.target.value as Flow)}
              className="w-full border p-2 rounded"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>

          <input
            type="text"
            placeholder="Merchant / Description"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            className="w-full border p-2 rounded"
          />

          <textarea
            placeholder="Comment / Note"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="w-full border p-2 rounded"
          />

          <select
            value={txType}
            onChange={(e) => setTxType(e.target.value as TxType)}
            className="w-full border p-2 rounded"
          >
            <option value="one-time">One-time</option>
            <option value="recurring">Recurring</option>
          </select>

          <button type="submit" className="w-full bg-black text-white py-2 rounded hover:opacity-90">
            Add Transaction
          </button>
        </form>

        {/* Transactions */}
        <div className="mt-8">
          {selectedMonth === ALL_MONTHS ? (
            <>
              <h2 className="text-lg font-semibold mb-3">Timeline (All months)</h2>

              {groupedByMonth.length === 0 ? (
                <div className="text-gray-500">No transactions yet.</div>
              ) : (
                <div className="space-y-6">
                  {(() => {
                    let runningBalance = 0; // starting from 0; we can add “starting balance” later if you want
                    return groupedByMonth.map(({ month, items }) => {
                      const monthTotals = sumIncomeExpense(items);
                      const start = runningBalance;
                      const end = runningBalance + monthTotals.net;
                      runningBalance = end;

                      const carryTo = nextMonth(month);

                      return (
                        <div key={month} className="border rounded-xl p-4 bg-gray-50">
                          <div className="flex items-baseline justify-between gap-3 mb-3">
                            <div className="text-lg font-semibold">{monthLabel(month)}</div>
                            <div className="text-sm text-gray-600">
                              Start:{" "}
                              <span className={start >= 0 ? "text-green-700 font-semibold" : "text-red-700 font-semibold"}>
                                {formatCurrency(start)}
                              </span>{" "}
                              • End:{" "}
                              <span className={end >= 0 ? "text-green-700 font-semibold" : "text-red-700 font-semibold"}>
                                {formatCurrency(end)}
                              </span>
                            </div>
                          </div>

                          {/* Month summary */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
                            <div className="border rounded-lg p-2 bg-green-50 border-green-200">
                              <div className="text-xs text-gray-600">Income</div>
                              <div className="font-semibold text-green-700">{formatCurrency(monthTotals.income)}</div>
                            </div>
                            <div className="border rounded-lg p-2 bg-red-50 border-red-200">
                              <div className="text-xs text-gray-600">Spending</div>
                              <div className="font-semibold text-red-700">{formatCurrency(monthTotals.expense)}</div>
                            </div>
                            <div className="border rounded-lg p-2 bg-white border-gray-200">
                              <div className="text-xs text-gray-600">Net</div>
                              <div className={`font-semibold ${monthTotals.net >= 0 ? "text-green-700" : "text-red-700"}`}>
                                {formatCurrency(monthTotals.net)}
                              </div>
                            </div>
                          </div>

                          {/* Transactions list */}
                          <div className="space-y-3">
                            {items
                              .slice()
                              .sort((a, b) => {
                                if (a.date !== b.date) return a.date > b.date ? -1 : 1; // show newest inside month
                                return b.createdAt - a.createdAt;
                              })
                              .map((tx) => {
                                const isEditing = editingId === tx.id;
                                const cardClass =
                                  tx.flow === "income" ? "bg-green-50 border-green-200" : "bg-red-50 border-red-200";
                                const amountClass = tx.flow === "income" ? "text-green-700" : "text-red-700";

                                return (
                                  <div key={tx.id} className={`rounded-lg p-4 border ${cardClass}`}>
                                    {!isEditing ? (
                                      <>
                                        <div className="flex items-center justify-between gap-3">
                                          <span className="font-medium truncate min-w-0">{tx.merchant}</span>
                                          <div className={`font-semibold ${amountClass} whitespace-nowrap shrink-0`}>
                                            {tx.flow === "income" ? "+" : "-"}
                                            {formatCurrency(tx.amount)}
                                          </div>
                                        </div>
                                        <div className="text-sm text-gray-600 mt-1">
                                          {tx.date} • {tx.txType} •{" "}
                                          <span className={amountClass}>{tx.flow}</span>
                                        </div>
                                        {tx.comment ? (
                                          <div className="text-sm text-gray-700 mt-1">{tx.comment}</div>
                                        ) : null}
                                        <div className="flex gap-2 mt-2">
                                          <button
                                            type="button"
                                            onClick={() => startEdit(tx)}
                                            className="p-1.5 rounded border border-gray-300 bg-white/80 hover:bg-white text-gray-600 hover:text-gray-900"
                                            title="Edit"
                                            aria-label="Edit"
                                          >
                                            <EditIcon />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setDeleteConfirmId(tx.id)}
                                            className="p-1.5 rounded border border-gray-300 bg-white/80 hover:bg-white text-gray-600 hover:text-gray-900"
                                            title="Delete"
                                            aria-label="Delete"
                                          >
                                            <TrashIcon />
                                          </button>
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <div className="text-sm font-semibold mb-3">Editing</div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                          <input
                                            type="date"
                                            value={editDate}
                                            onChange={(e) => setEditDate(e.target.value)}
                                            className="w-full border p-2 rounded bg-white"
                                          />

                                          <select
                                            value={editFlow}
                                            onChange={(e) => setEditFlow(e.target.value as Flow)}
                                            className="w-full border p-2 rounded bg-white"
                                          >
                                            <option value="expense">Expense</option>
                                            <option value="income">Income</option>
                                          </select>

                                          <input
                                            type="number"
                                            placeholder="Amount"
                                            value={editAmount}
                                            onChange={(e) => setEditAmount(e.target.value)}
                                            className="w-full border p-2 rounded bg-white"
                                            min="0"
                                            step="0.01"
                                          />

                                          <select
                                            value={editTxType}
                                            onChange={(e) => setEditTxType(e.target.value as TxType)}
                                            className="w-full border p-2 rounded bg-white"
                                          >
                                            <option value="one-time">One-time</option>
                                            <option value="recurring">Recurring</option>
                                          </select>
                                        </div>

                                        <input
                                          type="text"
                                          placeholder="Merchant / Description"
                                          value={editMerchant}
                                          onChange={(e) => setEditMerchant(e.target.value)}
                                          className="w-full border p-2 rounded mt-3 bg-white"
                                        />

                                        <textarea
                                          placeholder="Comment / Note"
                                          value={editComment}
                                          onChange={(e) => setEditComment(e.target.value)}
                                          className="w-full border p-2 rounded mt-3 bg-white"
                                        />

                                        <div className="mt-3 flex gap-2 justify-end">
                                          <button
                                            type="button"
                                            onClick={() => saveEdit(tx.id)}
                                            className="px-3 py-1 bg-black text-white rounded hover:opacity-90"
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            onClick={cancelEdit}
                                            className="px-3 py-1 border rounded bg-white/60 hover:bg-white"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                );
                              })}

                            {/* Carryover row */}
                            <div className="border rounded-lg p-3 bg-white border-gray-200 flex items-center justify-between">
                              <div className="text-sm text-gray-700">
                                Carryover to{" "}
                                <span className="font-semibold">{carryTo ? monthLabel(carryTo) : "next month"}</span>
                              </div>
                              <div className={`font-semibold ${end >= 0 ? "text-green-700" : "text-red-700"}`}>
                                {formatCurrency(end)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold mb-3">
                Transactions ({filteredTransactions.length}) • {monthLabel(selectedMonth)}
              </h2>

              {filteredTransactions.length === 0 ? (
                <div className="text-gray-500">No transactions for this filter.</div>
              ) : (
                <div className="space-y-3">
                  {filteredTransactions
                    .slice()
                    .sort((a, b) => {
                      if (a.date !== b.date) return a.date > b.date ? -1 : 1;
                      return b.createdAt - a.createdAt;
                    })
                    .map((tx) => {
                      const isEditing = editingId === tx.id;
                      const cardClass =
                        tx.flow === "income" ? "bg-green-50 border-green-200" : "bg-red-50 border-red-200";
                      const amountClass = tx.flow === "income" ? "text-green-700" : "text-red-700";

                      return (
                        <div key={tx.id} className={`rounded-lg p-4 border ${cardClass}`}>
                          {!isEditing ? (
                            <>
                              <div className="flex items-center justify-between gap-3">
                                <span className="font-medium truncate min-w-0">{tx.merchant}</span>
                                <div className={`font-semibold ${amountClass} whitespace-nowrap shrink-0`}>
                                  {tx.flow === "income" ? "+" : "-"}
                                  {formatCurrency(tx.amount)}
                                </div>
                              </div>
                              <div className="text-sm text-gray-600 mt-1">
                                {tx.date} • {tx.txType} •{" "}
                                <span className={amountClass}>{tx.flow}</span>
                              </div>
                              {tx.comment ? (
                                <div className="text-sm text-gray-700 mt-1">{tx.comment}</div>
                              ) : null}
                              <div className="flex gap-2 mt-2">
                                <button
                                  type="button"
                                  onClick={() => startEdit(tx)}
                                  className="p-1.5 rounded border border-gray-300 bg-white/80 hover:bg-white text-gray-600 hover:text-gray-900"
                                  title="Edit"
                                  aria-label="Edit"
                                >
                                  <EditIcon />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(tx.id)}
                                  className="p-1.5 rounded border border-gray-300 bg-white/80 hover:bg-white text-gray-600 hover:text-gray-900"
                                  title="Delete"
                                  aria-label="Delete"
                                >
                                  <TrashIcon />
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="text-sm font-semibold mb-3">Editing</div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input
                                  type="date"
                                  value={editDate}
                                  onChange={(e) => setEditDate(e.target.value)}
                                  className="w-full border p-2 rounded bg-white"
                                />

                                <select
                                  value={editFlow}
                                  onChange={(e) => setEditFlow(e.target.value as Flow)}
                                  className="w-full border p-2 rounded bg-white"
                                >
                                  <option value="expense">Expense</option>
                                  <option value="income">Income</option>
                                </select>

                                <input
                                  type="number"
                                  placeholder="Amount"
                                  value={editAmount}
                                  onChange={(e) => setEditAmount(e.target.value)}
                                  className="w-full border p-2 rounded bg-white"
                                  min="0"
                                  step="0.01"
                                />

                                <select
                                  value={editTxType}
                                  onChange={(e) => setEditTxType(e.target.value as TxType)}
                                  className="w-full border p-2 rounded bg-white"
                                >
                                  <option value="one-time">One-time</option>
                                  <option value="recurring">Recurring</option>
                                </select>
                              </div>

                              <input
                                type="text"
                                placeholder="Merchant / Description"
                                value={editMerchant}
                                onChange={(e) => setEditMerchant(e.target.value)}
                                className="w-full border p-2 rounded mt-3 bg-white"
                              />

                              <textarea
                                placeholder="Comment / Note"
                                value={editComment}
                                onChange={(e) => setEditComment(e.target.value)}
                                className="w-full border p-2 rounded mt-3 bg-white"
                              />

                              <div className="mt-3 flex gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={() => saveEdit(tx.id)}
                                  className="px-3 py-1 bg-black text-white rounded hover:opacity-90"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEdit}
                                  className="px-3 py-1 border rounded bg-white/60 hover:bg-white"
                                >
                                  Cancel
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {/* Carryover to next month (single-month view) */}
              <div className="mt-4 border rounded-lg p-3 bg-white border-gray-200 flex items-center justify-between">
                <div className="text-sm text-gray-700">
                  Carryover to <span className="font-semibold">{monthLabel(nextMonth(selectedMonth))}</span>
                </div>
                <div
                  className={`font-semibold ${
                    startingBalanceForSelectedMonth + totals.net >= 0 ? "text-green-700" : "text-red-700"
                  }`}
                >
                  {formatCurrency(startingBalanceForSelectedMonth + totals.net)}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="mt-8 text-xs text-gray-500">Data is saved in your browser (localStorage) on this device.</div>
      </div>
    </main>
  );
}
