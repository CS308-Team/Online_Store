import { useEffect, useState } from "react";
import { createCategory, deleteCategory, listCategories, renameCategory } from "../api/categories";
import { useAuth } from "../auth/useAuth";
import ConfirmDialog from "../components/ConfirmDialog";
import ErrorState from "../components/ErrorState";
import VinylLoader from "../components/VinylLoader";
import { categoryErrorMessage, validateCategoryName } from "../utils/categories";

// SHOP-179 (story SHOP-161): The product manager lists, adds, renames and deletes
// categories. A category that still has products cannot be deleted (backend SHOP-232).
const byName = (a, b) => String(a.name).localeCompare(String(b.name));

export default function CategoryManagerPage() {
  const { auth } = useAuth();
  const [state, setState] = useState({ loading: true, categories: [], error: null });
  const [reload, setReload] = useState(0);

  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);

  // { id, name, error, saving } while a row is being renamed
  const [editing, setEditing] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  // { kind: "ok" | "error", text } shown above the table after a change
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    listCategories()
      .then((categories) => active && setState({ loading: false, categories: Array.isArray(categories) ? categories : [], error: null }))
      .catch((error) => active && setState({ loading: false, categories: [], error }));
    return () => { active = false; };
  }, [reload]);

  const refresh = () => setReload((n) => n + 1);

  if (state.loading) return <VinylLoader label="Loading categories…" />;
  if (state.error) {
    return (
      <ErrorState
        message={state.error.status === 0 ? state.error.message : "Couldn't load the categories. Please try again."}
        onRetry={() => { setState((s) => ({ ...s, loading: true })); refresh(); }}
      />
    );
  }

  const { categories } = state;

  const add = async (e) => {
    e.preventDefault();
    if (adding) return;
    setNotice(null);
    const problem = validateCategoryName(newName, categories);
    setAddError(problem);
    if (problem) { document.getElementById("new-category")?.focus(); return; }

    setAdding(true);
    try {
      const created = await createCategory(newName.trim(), auth.token);
      setState((s) => ({ ...s, categories: [...s.categories, created ?? { id: Date.now(), name: newName.trim() }] }));
      setNotice({ kind: "ok", text: `“${newName.trim()}” was added.` });
      setNewName("");
      if (!created?.id) refresh();
    } catch (err) {
      setAddError(categoryErrorMessage(err, "add"));
    } finally {
      setAdding(false);
    }
  };

  const saveRename = async () => {
    if (!editing || editing.saving) return;
    const original = categories.find((c) => c.id === editing.id);
    if (original && editing.name.trim() === String(original.name)) { setEditing(null); return; }
    const problem = validateCategoryName(editing.name, categories, editing.id);
    if (problem) { setEditing((ed) => ({ ...ed, error: problem })); return; }

    setEditing((ed) => ({ ...ed, saving: true, error: "" }));
    try {
      const saved = await renameCategory(editing.id, editing.name.trim(), auth.token);
      const name = saved?.name ?? editing.name.trim();
      setState((s) => ({ ...s, categories: s.categories.map((c) => (c.id === editing.id ? { ...c, name } : c)) }));
      setNotice({ kind: "ok", text: `Renamed to “${name}”.` });
      setEditing(null);
    } catch (err) {
      setEditing((ed) => ({ ...ed, saving: false, error: categoryErrorMessage(err, "rename") }));
      if (err.status === 404) refresh();
    }
  };

  const confirmDelete = async () => {
    const category = toDelete;
    setToDelete(null);
    setNotice(null);
    try {
      await deleteCategory(category.id, auth.token);
      setState((s) => ({ ...s, categories: s.categories.filter((c) => c.id !== category.id) }));
      setNotice({ kind: "ok", text: `“${category.name}” was deleted.` });
    } catch (err) {
      setNotice({ kind: "error", text: categoryErrorMessage(err, "delete") });
      if (err.status === 404) refresh();
    }
  };

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">Categories</h1>
        <span className="mono-xs" role="status">{categories.length} {categories.length === 1 ? "category" : "categories"}</span>
      </div>

      <form className="category-add" onSubmit={add} noValidate>
        <div className="field">
          <label htmlFor="new-category">New category</label>
          <input id="new-category" className={"input" + (addError ? " invalid" : "")} value={newName} maxLength={100}
                 onChange={(e) => { setNewName(e.target.value); if (addError) setAddError(""); }}
                 aria-invalid={Boolean(addError)} aria-describedby={addError ? "new-category-error" : undefined} />
          {addError && <span id="new-category-error" className="field-error">{addError}</span>}
        </div>
        <button type="submit" className="btn" disabled={adding}>{adding ? "Adding…" : "Add category"}</button>
      </form>

      {notice && (
        <p className={notice.kind === "ok" ? "form-notice" : "form-alert"} role={notice.kind === "ok" ? "status" : "alert"}>
          {notice.text}
        </p>
      )}

      {categories.length === 0 ? (
        <div className="card empty-state">
          <span className="mono-xs">No categories</span>
          <h3>Add the first category above.</h3>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table category-table">
            <thead><tr><th>ID</th><th>Name</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {[...categories].sort(byName).map((c) => (
                <tr key={c.id}>
                  <td className="mono-xs">#{c.id}</td>
                  <td>
                    {editing?.id === c.id ? (
                      <div className="field category-rename">
                        <label htmlFor={`rename-${c.id}`} className="visually-hidden">New name for {c.name}</label>
                        <input id={`rename-${c.id}`} className={"input" + (editing.error ? " invalid" : "")} autoFocus
                               value={editing.name} maxLength={100} disabled={editing.saving}
                               onChange={(e) => setEditing((ed) => ({ ...ed, name: e.target.value, error: "" }))}
                               onKeyDown={(e) => {
                                 if (e.key === "Enter") { e.preventDefault(); saveRename(); }
                                 if (e.key === "Escape") setEditing(null);
                               }} />
                        {editing.error && <span className="field-error" role="alert">{editing.error}</span>}
                      </div>
                    ) : c.name}
                  </td>
                  <td className="category-actions">
                    {editing?.id === c.id ? (
                      <>
                        <button type="button" className="btn btn-sm" onClick={saveRename} disabled={editing.saving}>
                          {editing.saving ? "Saving…" : "Save"}
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(null)} disabled={editing.saving}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="btn btn-sm btn-ghost" aria-label={`Rename ${c.name}`}
                                onClick={() => { setNotice(null); setEditing({ id: c.id, name: String(c.name), error: "", saving: false }); }}>
                          Rename
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" aria-label={`Delete ${c.name}`}
                                onClick={() => { setNotice(null); setToDelete(c); }}>
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {toDelete && (
        <ConfirmDialog
          title={`Delete “${toDelete.name}”?`}
          message="A category that still has products cannot be deleted. This cannot be undone."
          confirmLabel="Delete category"
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </section>
  );
}
