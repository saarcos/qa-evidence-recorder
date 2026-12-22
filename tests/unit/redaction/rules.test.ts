import { describe, expect, it } from "vitest";
import { createKeyClassifier } from "../../../src/core/redaction/rules";

const classify = createKeyClassifier(["employee_code", "nip"]);

describe("key classification", () => {
  it.each([
    "password",
    "PASSWORD",
    "newPassword",
    "user[password]",
    "password_confirmation",
    "passwd",
    "pwd",
    "pass",
    "clave",
    "contraseña",
    "client_secret",
    "otp",
    "pinCode",
    "card-number",
    "creditCardNumber",
    "cvv",
    "secret_token",
    "employeeCode",
    "nip",
  ])("%s is permanent", (key) => {
    expect(classify(key)).toBe("permanent");
  });

  it.each([
    "token",
    "accessToken",
    "refresh-token",
    "id_token",
    "authtoken",
    "api_key",
    "X-Api-Key",
    "sessionId",
    "PHPSESSIONID",
    "X-CSRF-Token",
    "Authorization",
    "jwt",
  ])("%s is recoverable", (key) => {
    expect(classify(key)).toBe("recoverable");
  });

  it.each(["email", "compass", "passenger", "pinterest", "token_type", "expires_in", "snippet"])(
    "%s is not sensitive",
    (key) => {
      expect(classify(key)).toBeNull();
    },
  );
});
