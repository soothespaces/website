import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACCOUNT_DELETED_HREF,
  DELETE_FAILURE_MESSAGES,
  confirmationMatches,
  deleteFailureReason,
  isAccountDeletedSearch,
  withoutAccountDeleted,
} from "./delete-account.ts";

describe("confirmationMatches", () => {
  it("accepts delete in any case with spaces around it", () => {
    assert.ok(confirmationMatches("delete"));
    assert.ok(confirmationMatches("  Delete "));
    assert.ok(confirmationMatches("DELETE"));
  });

  it("rejects anything else", () => {
    assert.ok(!confirmationMatches(""));
    assert.ok(!confirmationMatches("delet"));
    assert.ok(!confirmationMatches("delete account"));
    assert.ok(!confirmationMatches("yes"));
  });
});

describe("deleteFailureReason", () => {
  it("treats a missing function as not available yet", () => {
    assert.equal(deleteFailureReason({ code: "PGRST202" }), "unavailable");
    assert.equal(deleteFailureReason({ code: "42883" }), "unavailable");
  });

  it("treats only the function's not-signed-in error as signed out", () => {
    assert.equal(deleteFailureReason({ code: "PT401" }), "signed-out");
    assert.equal(deleteFailureReason({ code: "42501" }), "failed");
  });

  it("treats anything else as a failure to retry", () => {
    assert.equal(deleteFailureReason({ code: "" }), "failed");
    assert.equal(deleteFailureReason({ code: "57014" }), "failed");
    assert.equal(deleteFailureReason(null), "failed");
  });

  it("has a message for every reason", () => {
    for (const reason of ["signed-out", "unavailable", "failed"] as const) {
      assert.ok(DELETE_FAILURE_MESSAGES[reason].length > 0);
    }
  });
});

describe("the account-deleted flag", () => {
  it("is set by the redirect after deleting", () => {
    assert.equal(ACCOUNT_DELETED_HREF, "/?account=deleted");
    assert.ok(isAccountDeletedSearch(new URL(ACCOUNT_DELETED_HREF, "https://x.test").search));
  });

  it("is not set otherwise", () => {
    assert.ok(!isAccountDeletedSearch(""));
    assert.ok(!isAccountDeletedSearch("?account=other"));
  });

  it("comes off the address and keeps other params", () => {
    assert.equal(withoutAccountDeleted("?account=deleted"), "");
    assert.equal(withoutAccountDeleted("?account=deleted&space=abc"), "?space=abc");
  });
});
