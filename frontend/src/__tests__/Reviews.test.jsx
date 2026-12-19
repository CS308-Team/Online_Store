import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../auth/context";
import ProductReviews from "../components/ProductReviews";
import StarRating from "../components/StarRating";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const reviewsBody = {
  average_rating: 4.5, rating_count: 2,
  reviews: [
    { id: 1, user_name: "Ayşe", rating: 5, comment: "Warm sound, great pressing.", created_at: "2026-11-30T10:00:00" },
    { id: 2, user_name: "Mert", rating: 4, comment: "Arrived quickly.", created_at: "2026-11-28T10:00:00" },
  ],
};
const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

// Answers like the backend: /reviews (public list), /my-review (this customer),
// POST /reviews (new rating), PATCH /my-review (add a comment to the rating)
function mockApi({
  list = reviewsBody,
  mine = { delivered: true, review: null },
  post = { status: 201, body: { id: 9, rating: 4, comment_status: null } },
  patch = { status: 200, body: { id: 9, rating: 4, comment: "Lovely record", comment_status: "pending" } },
} = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith("/my-review") && options.method === "PATCH") return ok(patch.body, patch.status);
    if (u.endsWith("/my-review")) return ok(mine);
    if (u.endsWith("/reviews") && options.method === "POST") return ok(post.body, post.status);
    if (u.endsWith("/reviews")) return ok(list);
    return ok({}, 404);
  });
}

const renderReviews = (auth = { token: "t0k", role: "Customer" }, logout = vi.fn()) => render(
  <AuthContext.Provider value={{ auth, isLoggedIn: Boolean(auth), logout }}>
    <MemoryRouter initialEntries={["/products/3"]}>
      <ProductReviews productId={3} />
    </MemoryRouter>
  </AuthContext.Provider>
);

describe("StarRating input mode (SHOP-182)", () => {
  it("is a group of 5 radio buttons and reports the chosen star", () => {
    const onChange = vi.fn();
    render(<StarRating value={0} onChange={onChange} />);
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("marks the current value as checked", () => {
    render(<StarRating value={3} onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: "3 stars" }).checked).toBe(true);
    expect(screen.getByText("3 / 5")).toBeTruthy();
  });

  it("still shows a read-only average without onChange", () => {
    render(<StarRating value={4.25} count={8} />);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByLabelText("Rated 4.3 out of 5")).toBeTruthy();
  });
});

describe("Reviews section (SHOP-186)", () => {
  it("shows the average, the number of ratings and the approved comments", async () => {
    mockApi();
    renderReviews(null);
    expect(await screen.findByText("Warm sound, great pressing.")).toBeTruthy();
    expect(screen.getByText("4.5")).toBeTruthy();
    expect(screen.getByText("2 ratings")).toBeTruthy();
    expect(screen.getByText("Ayşe")).toBeTruthy();
  });

  it("says so when there are no reviews yet", async () => {
    mockApi({ list: { average_rating: null, rating_count: 0, reviews: [] } });
    renderReviews(null);
    expect(await screen.findByText(/No reviews yet/)).toBeTruthy();
  });

  it("shows an error with a working Try again button", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(ok({ detail: "boom" }, 500));
    renderReviews(null);
    expect(await screen.findByText("Couldn't load the reviews.")).toBeTruthy();
    spy.mockResolvedValue(ok(reviewsBody));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Arrived quickly.")).toBeTruthy();
  });
});

describe("Review form (SHOP-183, SHOP-184)", () => {
  it("asks guests to log in instead of showing the form", async () => {
    mockApi();
    renderReviews(null);
    await screen.findByText("Ayşe");
    expect(screen.queryByRole("form", { name: "Rate this product" })).toBeNull();
    expect(screen.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login");
  });

  it("does not show the form to staff roles", async () => {
    mockApi();
    renderReviews({ token: "t", role: "Product Manager" });
    await screen.findByText("Ayşe");
    expect(screen.queryByRole("form", { name: "Rate this product" })).toBeNull();
    expect(screen.queryByText(/Log in/)).toBeNull();
  });

  it("explains that a product must be delivered first", async () => {
    mockApi({ mine: { delivered: false, review: null } });
    renderReviews();
    expect(await screen.findByText(/after it has been delivered to you/)).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Rate this product" })).toBeNull();
  });

  it("logs out when the token is refused", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).endsWith("/my-review") ? ok({ detail: "Invalid token" }, 401) : ok(reviewsBody));
    const logout = vi.fn();
    renderReviews({ token: "old", role: "Customer" }, logout);
    await vi.waitFor(() => expect(logout).toHaveBeenCalled());
  });
});

describe("Rating and comment are separate (SHOP-362)", () => {
  const rate = async (stars) => {
    await screen.findByRole("form", { name: "Rate this product" });
    fireEvent.click(screen.getByRole("radio", { name: `${stars} stars` }));
    fireEvent.click(screen.getByRole("button", { name: "Save rating" }));
  };

  it("shows a rating part and a comment part, each with its own button", async () => {
    mockApi();
    renderReviews();
    expect(await screen.findByRole("form", { name: "Rate this product" })).toBeTruthy();
    expect(screen.getByRole("form", { name: "Write a comment" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save rating" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send comment" })).toBeTruthy();
  });

  it("lets a customer write a comment before giving a rating", async () => {
    const spy = mockApi({ patch: { status: 200, body: { id: 9, rating: null, comment: "Nice", comment_status: "pending" } } });
    renderReviews();
    await screen.findByRole("form", { name: "Write a comment" });
    expect(screen.getByLabelText("Comment").disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "Nice" } });
    fireEvent.click(screen.getByRole("button", { name: "Send comment" }));

    expect(await screen.findByText("Thanks! Your comment will appear after a product manager approves it.")).toBeTruthy();
    expect(screen.getByRole("form", { name: "Rate this product" })).toBeTruthy(); // the rating can still be given
    const [url] = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(String(url)).toBe("/api/products/3/my-review");
  });

  it("lets a customer who only commented earlier add a rating", async () => {
    mockApi({
      mine: { delivered: true, review: { id: 4, rating: null, comment: "Nice", comment_status: "pending" } },
      post: { status: 201, body: { id: 4, rating: 5, comment_status: "pending" } },
    });
    renderReviews();
    expect(await screen.findByText("Your comment is waiting for a product manager’s approval.")).toBeTruthy();
    await rate(5);
    expect(await screen.findByText("Thanks! Your rating counts now.")).toBeTruthy();
    expect(screen.getByText("“Nice”")).toBeTruthy(); // the earlier comment is kept
  });

  it("shows the backend's refusal when commenting on a product that was not delivered", async () => {
    mockApi({ patch: { status: 403, body: { detail: "You can only comment on products delivered to you" } } });
    renderReviews();
    await screen.findByRole("form", { name: "Write a comment" });
    fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "Nice" } });
    fireEvent.click(screen.getByRole("button", { name: "Send comment" }));
    expect(await screen.findByText("You can only comment on products that were delivered to you.")).toBeTruthy();
  });

  it("requires a star before saving the rating", async () => {
    const spy = mockApi();
    renderReviews();
    fireEvent.click(await screen.findByRole("button", { name: "Save rating" }));
    expect(screen.getByText("Choose 1 to 5 stars.")).toBeTruthy();
    expect(spy.mock.calls.some(([, o]) => o?.method === "POST")).toBe(false);
  });

  it("saves only the rating: POST with no comment, and it counts right away", async () => {
    const spy = mockApi();
    renderReviews();
    await rate(4);
    expect(await screen.findByText("Thanks! Your rating counts now.")).toBeTruthy();
    const [url, options] = spy.mock.calls.find(([, o]) => o?.method === "POST");
    expect(String(url)).toBe("/api/products/3/reviews");
    expect(JSON.parse(options.body)).toEqual({ rating: 4, comment: null });
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("reloads the list after rating so the average includes it", async () => {
    const spy = mockApi();
    renderReviews();
    await screen.findByRole("form", { name: "Rate this product" });
    const listCalls = () => spy.mock.calls.filter(([u, o]) => String(u).endsWith("/reviews") && o?.method === "GET").length;
    const before = listCalls();
    await rate(5);
    await screen.findByText("Thanks! Your rating counts now.");
    await vi.waitFor(() => expect(listCalls()).toBe(before + 1));
  });

  it("opens the comment box after the rating, then sends the comment with PATCH", async () => {
    const spy = mockApi();
    renderReviews();
    await rate(4);
    await screen.findByText("Thanks! Your rating counts now.");
    expect(screen.getByLabelText("Comment").disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "  Lovely record  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send comment" }));

    expect(await screen.findByText("Thanks! Your comment will appear after a product manager approves it.")).toBeTruthy();
    expect(screen.getByText("“Lovely record”")).toBeTruthy();
    const [url, options] = spy.mock.calls.find(([, o]) => o?.method === "PATCH");
    expect(String(url)).toBe("/api/products/3/my-review");
    expect(JSON.parse(options.body)).toEqual({ comment: "Lovely record" });
    expect(options.headers.Authorization).toBe("Bearer t0k");
  });

  it("lets a customer who only rated earlier add a comment later", async () => {
    mockApi({ mine: { delivered: true, review: { id: 4, rating: 5, comment: null, comment_status: null } } });
    renderReviews();
    expect(await screen.findByText("Your rating counts in the average.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Rate this product" })).toBeNull();
    expect(screen.getByLabelText("Comment").disabled).toBe(false);
  });

  it("does not send an empty comment", async () => {
    const spy = mockApi({ mine: { delivered: true, review: { id: 4, rating: 5, comment: null, comment_status: null } } });
    renderReviews();
    await screen.findByRole("form", { name: "Write a comment" });
    fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Send comment" }));
    expect(screen.getByText("Write a comment first.")).toBeTruthy();
    expect(spy.mock.calls.some(([, o]) => o?.method === "PATCH")).toBe(false);
  });

  it("shows a waiting comment and its status instead of the comment box", async () => {
    mockApi({ mine: { delivered: true, review: { id: 4, rating: 2, comment: "Scratched.", comment_status: "pending" } } });
    renderReviews();
    expect(await screen.findByText("“Scratched.”")).toBeTruthy();
    expect(screen.getByText("Your comment is waiting for a product manager’s approval.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Write a comment" })).toBeNull();
  });

  it("says a comment is published once approved", async () => {
    mockApi({ mine: { delivered: true, review: { id: 4, rating: 5, comment: "Great.", comment_status: "approved" } } });
    renderReviews();
    expect(await screen.findByText("Your comment is published.")).toBeTruthy();
  });

  it("lets the customer write a new comment after a rejected one", async () => {
    mockApi({ mine: { delivered: true, review: { id: 4, rating: 3, comment: "Visit my shop!", comment_status: "rejected" } } });
    renderReviews();
    expect(await screen.findByText("Your earlier comment was not approved. You can write a new one.")).toBeTruthy();
    expect(screen.getByLabelText("Comment").disabled).toBe(false);
  });

  it("explains when the backend cannot add comments to a rating yet", async () => {
    mockApi({
      mine: { delivered: true, review: { id: 4, rating: 5, comment: null, comment_status: null } },
      patch: { status: 405, body: { detail: "Method Not Allowed" } },
    });
    renderReviews();
    await screen.findByRole("form", { name: "Write a comment" });
    fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "Nice" } });
    fireEvent.click(screen.getByRole("button", { name: "Send comment" }));
    expect(await screen.findByText(/Comments can't be added to a saved rating yet/)).toBeTruthy();
  });

  it("shows the backend's refusal when the product was not delivered", async () => {
    mockApi({ post: { status: 403, body: { detail: "You can only review products delivered to you" } } });
    renderReviews();
    await rate(3);
    expect(await screen.findByText("You can only rate products that were delivered to you.")).toBeTruthy();
  });
});
