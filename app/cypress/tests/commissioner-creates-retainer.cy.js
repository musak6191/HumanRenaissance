describe("commissioner retainers", () => {
  it("logs in as a commissioner and creates a retainer for an art group", () => {
    cy.env(["COMMISSIONER_EMAIL", "COMMISSIONER_PASSWORD"]).then(
      ({ COMMISSIONER_EMAIL: email, COMMISSIONER_PASSWORD: password }) => {
        expect(email, "COMMISSIONER_EMAIL must be configured").to.be.a("string").and.not.be.empty;
        expect(password, "COMMISSIONER_PASSWORD must be configured").to.be.a("string").and.not.be.empty;

        const prompt = `Cypress e2e retainer ${Date.now()}`;

        cy.visit("/login");
        cy.get('input[name="email"]').type(email);
        cy.get('input[name="password"]').type(password, { log: false });
        cy.get('button[type="submit"]').click();

        cy.contains("h1", "Commissions").should("be.visible");
        cy.get('button[aria-label="Create a new commission"]').click();
        cy.get('textarea[name="prompt"]').type(prompt);
        cy.get('input[name="gage"]').type("25");
        cy.get('input[name="retainer"]').check({ force: true });

        cy.get(".retainer-group-column")
          .find("button.art-convention-group-option")
          .first()
          .should("be.visible")
          .click();
        cy.get(".retainer-group-column button[aria-pressed='true']").should("be.visible");

        cy.get('button[aria-label="Continue"]').click();

        cy.get("#active-retainers-title")
          .closest("section")
          .contains("button", prompt)
          .should("be.visible");
      },
    );
  });
});
