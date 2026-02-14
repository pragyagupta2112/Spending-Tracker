"use client";

import React, { useEffect, useMemo, useState } from "react";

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

  // ---- Editing ----
  const [editingId, setEditingId] = useState<string | null>(null);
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

  // ---- Compute starting balance for a given month (based on all previous months) ----
  const startingBalanceForSelectedMonth = useMemo(() => {
    if (selectedMonth === ALL_MONTHS) return 0;
    const prev = allSortedAsc.filter((t) => monthFromDate(t.date) < selectedMonth);
    const { net } = sumIncomeExpense(prev);
    return net; // starting from 0
  }, [allSortedAsc, selectedMonth]);

  // ---- Filtered transactions for single-month view ----
  const filteredTransactions = useMemo(() => {
    const base =
      selectedMonth === ALL_MONTHS
        ? allSortedAsc
        : allSortedAsc.filter((t) => monthFromDate(t.date) === selectedMonth);

    return base.filter((t) => (flowFilter === "all" ? true : t.flow === flowFilter));
  }, [allSortedAsc, selectedMonth, flowFilter]);

  // ---- Totals for current filter view ----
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

  function deleteTx(id: string) {
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    if (editingId === id) cancelEdit();
  }

  // ---- Classes for net ----
  const netClass = totals.net >= 0 ? "text-green-700" : "text-red-700";

  return (
    <main className="min-h-screen bg-gray-100 p-8">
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
                                      <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                          <div className="font-medium truncate">{tx.merchant}</div>
                                          <div className="text-sm text-gray-600">
                                            {tx.date} • {tx.txType} •{" "}
                                            <span className={amountClass}>{tx.flow}</span>
                                          </div>
                                          {tx.comment ? (
                                            <div className="text-sm text-gray-700 mt-1">{tx.comment}</div>
                                          ) : null}
                                        </div>

                                        <div className="text-right whitespace-nowrap">
                                          <div className={`font-semibold ${amountClass}`}>
                                            {tx.flow === "income" ? "+" : "-"}
                                            {formatCurrency(tx.amount)}
                                          </div>

                                          <div className="mt-2 flex gap-2 justify-end">
                                            <button
                                              type="button"
                                              onClick={() => startEdit(tx)}
                                              className="px-3 py-1 border rounded bg-white/60 hover:bg-white"
                                            >
                                              Edit
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => deleteTx(tx.id)}
                                              className="px-3 py-1 border rounded bg-white/60 hover:bg-white"
                                            >
                                              Delete
                                            </button>
                                          </div>
                                        </div>
                                      </div>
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
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="font-medium truncate">{tx.merchant}</div>
                                <div className="text-sm text-gray-600">
                                  {tx.date} • {tx.txType} •{" "}
                                  <span className={amountClass}>{tx.flow}</span>
                                </div>
                                {tx.comment ? <div className="text-sm text-gray-700 mt-1">{tx.comment}</div> : null}
                              </div>

                              <div className="text-right whitespace-nowrap">
                                <div className={`font-semibold ${amountClass}`}>
                                  {tx.flow === "income" ? "+" : "-"}
                                  {formatCurrency(tx.amount)}
                                </div>

                                <div className="mt-2 flex gap-2 justify-end">
                                  <button
                                    type="button"
                                    onClick={() => startEdit(tx)}
                                    className="px-3 py-1 border rounded bg-white/60 hover:bg-white"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteTx(tx.id)}
                                    className="px-3 py-1 border rounded bg-white/60 hover:bg-white"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                            </div>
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
