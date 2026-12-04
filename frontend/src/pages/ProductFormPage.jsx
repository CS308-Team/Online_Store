import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { listCategories } from "../api/categories";
import { createProduct, getProduct, updateProduct } from "../api/products";
import { useAuth } from "../auth/useAuth";
import ErrorState from "../components/ErrorState";
import FormField from "../components/FormField";
import VinylLoader from "../components/VinylLoader";
import { EMPTY_PRODUCT, fromProduct, productSaveErrorMessage, toProductPayload } from "../utils/productForm";

// SHOP-176 (story SHOP-160): The same form adds a product (/product-manager/products/new)
// and edits one (/product-manager/products/:id/edit). Requirement 9 fields plus cost.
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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([listCategories(), editing ? getProduct(id) : Promise.resolve(null)])
      .then(([cats, product]) => {
        if (!active) return;
        setCategories(Array.isArray(cats) ? cats : []);
        if (product) setValues(fromProduct(product));
        setLoad({ loading: false, error: null });
      })
      .catch((error) => active && setLoad({ loading: false, error }));
    return () => { active = false; };
  }, [id, editing, reload]);

  if (load.loading) return <VinylLoader label={editing ? "Loading product…" : "Loading…"} />;
  if (load.error) {
    const message = load.error.status === 0 ? load.error.message
      : load.error.status === 404 && editing ? "This product could not be found."
      : "Couldn't load the form. Please try again.";
    return <ErrorState message={message} onRetry={() => { setLoad({ loading: true, error: null }); setReload((n) => n + 1); }} />;
  }

  const update = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setFormError("");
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
    }
  };

  const field = (name) => ({ id: name, value: values[name], onChange: update(name), disabled: saving });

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
          <legend className="mono-xs">Price and stock</legend>
          <div className="product-form-row">
            <FormField label="Price (₺)" type="number" inputMode="decimal" min="0" step="0.01" {...field("price")} />
            <FormField label="Cost (₺)" type="number" inputMode="decimal" min="0" step="0.01"
                       placeholder="Defaults to 50% of price" {...field("cost")} />
          </div>
          <FormField label="Stock" type="number" inputMode="numeric" min="0" step="1" {...field("stock")} />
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
