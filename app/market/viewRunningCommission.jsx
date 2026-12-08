"use client";

import { useCallback, useEffect, useState } from "react";
import Chat from "../chats/chat";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

async function requestJson(path, options) {
  const response = await authFetch(`${apiBaseUrl}${path}`, options);
  const result = response.status === 204 ? null : await response.json();

  if (!response.ok) {
    const requestError = new Error(
      result.message || "Unable to load running commission.",
    );
    requestError.status = response.status;
    throw requestError;
  }

  return result;
}

function formatBudget(value) {
  if (value === null || value === undefined || value === "") return "Not specified";
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatDate(value) {
  if (!value) return "In progress";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "In progress"
    : date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

export default function ViewRunningCommission({
  commissionId,
  canClose,
  navigation,
  onBack,
  onChatReady,
  onStartCall,
}) {
  const [commission, setCommission] = useState(null);
  const [chatId, setChatId] = useState(null);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [todos, setTodos] = useState([]);
  const [todoInput, setTodoInput] = useState("");
  const [todoSaving, setTodoSaving] = useState(false);
  const [todoError, setTodoError] = useState("");
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState("");

  const refreshTodos = useCallback(async () => {
    try {
      const tasks = await requestJson(`/api/commission/${commissionId}/tasks`);
      setTodos(tasks);
      setTodoError("");
    } catch (requestError) {
      if (requestError.status === 404) {
        onBack();
        return;
      }
      setTodoError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to refresh the shared to-do list.",
      );
    }
  }, [commissionId, onBack]);

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setError("");

      try {
        const [commissionResult, chatResult, taskResult] = await Promise.all([
          requestJson(`/api/commission/${commissionId}`),
          requestJson(`/api/chat/commission/${commissionId}`),
          requestJson(`/api/commission/${commissionId}/tasks`),
        ]);

        if (active) {
          setCommission(commissionResult);
          setChatId(chatResult.chatId);
          setImages(chatResult.pictures || []);
          setTodos(taskResult);
          onChatReady(chatResult.chatId);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load running commission.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, [commissionId, onChatReady]);

  useEffect(() => {
    const interval = setInterval(refreshTodos, 15000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshTodos();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshTodos]);

  const addChatImages = useCallback((messages) => {
    setImages((current) => {
      const imagesById = new Map(current.map((image) => [image.id, image]));
      messages.forEach((image) => imagesById.set(image.id, image));
      return [...imagesById.values()].sort(
        (first, second) => Date.parse(second.sentAt) - Date.parse(first.sentAt),
      );
    });
  }, []);

  async function addTodo(event) {
    event.preventDefault();
    const text = todoInput.trim();
    if (!text || todoSaving) return;

    setTodoSaving(true);
    setTodoError("");
    try {
      const task = await requestJson(`/api/commission/${commissionId}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      setTodos((current) => [...current, task]);
      setTodoInput("");
    } catch (requestError) {
      setTodoError(requestError instanceof Error ? requestError.message : "Unable to add task.");
    } finally {
      setTodoSaving(false);
    }
  }

  async function toggleTodo(todo) {
    if (todoSaving) return;
    setTodoSaving(true);
    setTodoError("");
    try {
      const updatedTask = await requestJson(
        `/api/commission/${commissionId}/tasks/${encodeURIComponent(todo.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed: !todo.completed }),
        },
      );
      setTodos((current) =>
        current.map((currentTodo) =>
          currentTodo.id === todo.id ? updatedTask : currentTodo,
        ),
      );
    } catch (requestError) {
      setTodoError(requestError instanceof Error ? requestError.message : "Unable to update task.");
    } finally {
      setTodoSaving(false);
    }
  }

  async function removeTodo(todoId) {
    if (todoSaving) return;
    setTodoSaving(true);
    setTodoError("");
    try {
      await requestJson(
        `/api/commission/${commissionId}/tasks/${encodeURIComponent(todoId)}`,
        { method: "DELETE" },
      );
      setTodos((current) => current.filter((todo) => todo.id !== todoId));
    } catch (requestError) {
      setTodoError(requestError instanceof Error ? requestError.message : "Unable to remove task.");
    } finally {
      setTodoSaving(false);
    }
  }

  async function closeCommission() {
    if (closing) return;
    setClosing(true);
    setCloseError("");
    try {
      await requestJson(`/api/commission/${commissionId}/close`, { method: "POST" });
      onBack();
    } catch (requestError) {
      setCloseError(
        requestError instanceof Error ? requestError.message : "Unable to close commission.",
      );
    } finally {
      setClosing(false);
    }
  }

  return (
    <main className="prompt-page running-commission-page artist-market-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">H</header>

      {loading ? (
        <p className="running-commission-status">Loading commission...</p>
      ) : error ? (
        <div className="running-commission-status" role="alert">
          <p>{error}</p>
          <button type="button" className="running-commission-error-back" onClick={onBack}>
            Back to commissions
          </button>
        </div>
      ) : commission ? (
        <>
          <div className="running-commission-heading">
            <button
              className="running-commission-back"
              type="button"
              onClick={onBack}
              aria-label="Back to commissions"
            >
              <span aria-hidden="true">‹</span> Market
            </button>
            <p className="running-commission-eyebrow">Commission dashboard</p>
            <h1>{commission.prompt}</h1>
            <div className="running-commission-facts">
              <span><strong>Gage</strong>{formatBudget(commission.budget)}</span>
              <span><strong>Started</strong>{formatDate(commission.startedAt)}</span>
              <span className="running-commission-status-label">In progress</span>
            </div>
          </div>

          <div className="running-commission-layout">
            {chatId ? (
              <Chat
                chatId={chatId}
                navigation={null}
                onBack={onBack}
                onStartCall={onStartCall}
                onMessagesChange={addChatImages}
                embedded
              />
            ) : (
              <section className="running-commission-panel running-chat-placeholder">
                <h2>Conversation</h2>
                <p>The commission chat is not available yet.</p>
              </section>
            )}

            <aside className="running-commission-sidebar">
              <section className="running-commission-panel running-media-panel" aria-labelledby="commission-media-title">
                <div className="running-panel-heading">
                  <h2 id="commission-media-title">Shared images</h2>
                  <span>{images.length}</span>
                </div>
                {images.length > 0 ? (
                  <div className="running-image-grid">
                    {images.map((image) => (
                      <a
                        key={image.id}
                        href={image.picture}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open shared image from ${formatDate(image.sentAt)}`}
                      >
                        <img src={image.picture} alt="Shared in the commission chat" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="running-panel-empty">Images shared in the conversation will appear here.</p>
                )}
              </section>

              <section className="running-commission-panel running-todo-panel" aria-labelledby="commission-todo-title">
                <div className="running-panel-heading">
                  <h2 id="commission-todo-title">To-do list</h2>
                  <span>{todos.filter((todo) => !todo.completed).length} left</span>
                </div>
                <form className="running-todo-form" onSubmit={addTodo}>
                  <label className="sr-only" htmlFor="commission-todo-input">Add a task</label>
                  <input
                    id="commission-todo-input"
                    value={todoInput}
                    onChange={(event) => setTodoInput(event.target.value)}
                    placeholder="Add a task..."
                    maxLength={160}
                  />
                  <button type="submit" disabled={!todoInput.trim() || todoSaving}>Add</button>
                </form>
                {todoError && <p className="running-todo-error" role="alert">{todoError}</p>}
                {todos.length > 0 ? (
                  <ul className="running-todo-list">
                    {todos.map((todo) => (
                      <li key={todo.id} className={todo.completed ? "is-done" : ""}>
                        <label>
                          <input
                            type="checkbox"
                            checked={todo.completed}
                            disabled={todoSaving}
                            onChange={() => toggleTodo(todo)}
                          />
                          <span>{todo.text}</span>
                        </label>
                        <button
                          type="button"
                          aria-label={`Remove ${todo.text}`}
                          disabled={todoSaving}
                          onClick={() => removeTodo(todo.id)}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="running-panel-empty">Add a task to keep this commission on track.</p>
                )}
              </section>
            </aside>
          </div>
          {canClose && (
            <footer className="running-commission-footer">
              {closeError && <p role="alert">{closeError}</p>}
              <button type="button" onClick={closeCommission} disabled={closing}>
                {closing ? "Closing commission..." : "Close commission"}
              </button>
            </footer>
          )}
        </>
      ) : null}
    </main>
  );
}
