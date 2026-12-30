import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { listCategories } from "../api/categories";
import { createProduct, getProduct, updateProduct } from "../api/products";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import FormField from "../components/FormField";
import VinylLoader from "../components/VinylLoader";
import {
  EMPTY_PRODUCT, PRODUCT_FIELDS, fromProduct, mapProductServerErrors, productSaveErrorMessage, toProductPayload, validateProduct,
} from "../utils/productForm";

// SHOP-176 (story SHOP-160): The same form adds a product (/product-manager/products/new)
// and edits one (/product-manager/products/:id/edit). Requirement 9 fields plus cost.
// SHOP-177: fields are checked before sending, and API validation errors appear next to them.
export default function ProductFormPage() {
  const { id } = useParams();
  const editing = id !== undefined;
  const navigate = useNavigate();
  const { auth } = useAuth();

  const [values, setValues] = useState(EMPTY_PRODUCT);
  const [categories, setCategories] = useState([]);
  const [load, setLoad] = useState({ loading: true, error: null });
  const [reload, setReload] = useState(0);
  const [formError, setFormError] = useState("");
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([listCategories(), editing ? getProduct(id, auth.token) : Promise.resolve(null)])
      .then(([cats, product]) => {
        if (!active) return;
        setCategories(Array.isArray(cats) ? cats : []);
        if (product) setValues(fromProduct(product));
        setLoad({ loading: false, error: null });
      })
      .catch((error) => active && setLoad({ loading: false, error }));
    return () => { active = false; };
  }, [id, editing, reload, auth.token]);

  if (load.loading) return <VinylLoader label={editing ? "Loading product…" : "Loading…"} />;
  if (load.error) {
    const message = load.error.status === 0 ? load.error.message
      : load.error.status === 404 && editing ? "This product could not be found."
      : "Couldn't load the form. Please try again.";
    return <ErrorState message={message} onRetry={() => { setLoad({ loading: true, error: null }); setReload((n) => n + 1); }} />;
  }

  // A field is checked when the manager leaves it, then again while it is fixed
  const update = (field) => (e) => {
    const next = { ...values, [field]: e.target.value };
    setValues(next);
    if (touched[field] || errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: touched[field] ? validateProduct(next)[field] ?? "" : "" }));
    }
  };
  const blur = (field) => () => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: validateProduct(values)[field] ?? "" }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError("");
    const found = validateProduct(values);
    setErrors(found);
    setTouched(Object.fromEntries(PRODUCT_FIELDS.map((f) => [f, true])));
    const firstInvalid = PRODUCT_FIELDS.find((f) => found[f]);
    if (firstInvalid) {
      setFormError("Some fields need attention.");
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    setSaving(true);
    try {
      const body = toProductPayload(values);
      const saved = editing ? await updateProduct(id, body, auth.token) : await createProduct(body, auth.token);
      navigate("/product-manager/products", {
        state: { productNotice: `“${saved?.name ?? body.name}” was ${editing ? "saved" : "added"}.` },
      });
    } catch (err) {
      setSaving(false);
      setFormError(productSaveErrorMessage(err, editing));
      const fieldErrors = err.status === 422 ? mapProductServerErrors(err.detail)
        : err.status === 409 ? { serialNumber: "Another product already uses this serial number." } : {};
      setErrors((prev) => ({ ...prev, ...fieldErrors }));
      const first = PRODUCT_FIELDS.find((f) => fieldErrors[f]);
      if (first) document.getElementById(first)?.focus();
    }
  };

  const field = (name) => ({
    id: name, value: values[name], onChange: update(name), onBlur: blur(name), error: errors[name], disabled: saving,
  });

  return (
    <section className="page">
      <div className="section-head">
        <h1 className="page-title">{editing ? "Edit product" : "New product"}</h1>
        <Link to="/product-manager/products" className="link mono-xs">Back to products</Link>
      </div>

      <form className="product-form" onSubmit={submit} noValidate>
        {formError && <p className="form-alert" role="alert">{formError}</p>}

        <fieldset className="card product-form-section">
          <legend className="mono-xs">Product</legend>
          <FormField label="Name" {...field("name")} />
          <div className="product-form-row">
            <FormField label="Model" {...field("model")} />
            <FormField label="Serial number" {...field("serialNumber")} />
          </div>
          <FormField label="Description" as="textarea" rows={4} {...field("description")} />
          <FormField label="Category" as="select" {...field("categoryId")}>
            <option value="">Choose a category</option>
            {categories.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </FormField>
        </fieldset>

        <fieldset className="card product-form-section">
          <legend className="mono-xs">Cost and stock</legend>
          <p className="mono-xs product-form-note">The price is set by the sales manager.</p>
          <div className="product-form-row">
            <FormField label="Cost (₺)" type="number" inputMode="decimal" min="0" step="0.01"
                       placeholder="Optional"
                       hint="Defaults to 50% of the first price set by the sales manager." {...field("cost")} />
            <FormField label="Stock" type="number" inputMode="numeric" min="0" step="1" {...field("stock")} />
          </div>
        </fieldset>

        <fieldset className="card product-form-section">
          <legend className="mono-xs">Warranty and distributor</legend>
          <div className="product-form-row">
            <FormField label="Warranty status" placeholder="e.g. 2 years" {...field("warrantyStatus")} />
            <FormField label="Distributor" {...field("distributor")} />
          </div>
        </fieldset>

        <div className="product-form-actions">
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add product"}
          </button>
          <Link to="/product-manager/products" className="btn btn-ghost">Cancel</Link>
        </div>
      </form>
    </section>
  );
}
