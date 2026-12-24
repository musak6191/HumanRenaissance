function registerAccount(accountType) {
  const uniqueId = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

  cy.visit("/register");
  cy.get('input[name="surname"]').type("Cypress");
  cy.get('input[name="familyName"]').type(`E2E ${accountType}`);
  cy.get('button[aria-label="Continue registration"]').click();

  cy.get('input[name="email"]').type(`cypress-${accountType}-${uniqueId}@example.com`);
  cy.get('input[name="password"]').type("Cypress-e2e-Password-123!", { log: false });
  cy.get('button[aria-label="Continue registration"]').click();

  cy.get('input[name="country"]').type("Germany");
  cy.get('input[name="postalCode"]').type("10115");
  cy.get('input[name="city"]').type("Berlin");
  cy.get('button[aria-label="Continue registration"]').click();

  cy.get(`input[name="accountType"][value="${accountType}"]`).check();
  cy.get('button[aria-label="Continue registration"]').click();
}

describe("account registration", () => {
  it("registers an artist account", () => {
    registerAccount("artist");

    cy.contains("h1", "Market").should("be.visible");
  });

  it("registers a commissioner account", () => {
    registerAccount("commissioner");

    cy.contains("h1", "Commissions").should("be.visible");
  });
});
