describe("commissioner commissions", () => {
  it("logs in as a commissioner and posts a commission", () => {
    cy.env(["COMMISSIONER_EMAIL", "COMMISSIONER_PASSWORD"]).then(
      ({ COMMISSIONER_EMAIL: email, COMMISSIONER_PASSWORD: password }) => {
        expect(email, "COMMISSIONER_EMAIL must be configured").to.be.a("string").and.not.be.empty;
        expect(password, "COMMISSIONER_PASSWORD must be configured").to.be.a("string").and.not.be.empty;

        const prompt = `Cypress e2e commission ${Date.now()}`;

        cy.visit("/login");
        cy.get('input[name="email"]').type(email);
        cy.get('input[name="password"]').type(password, { log: false });
        cy.get('button[type="submit"]').click();

        cy.contains("h1", "Commissions").should("be.visible");
        cy.get('button[aria-label="Create a new commission"]').click();
        cy.get('textarea[name="prompt"]').type(prompt);
        cy.get('input[name="gage"]').type("25");
        cy.get('button[aria-label="Continue"]').click();

        cy.contains("Your posted commissions").should("be.visible");
        cy.contains("button", prompt).should("be.visible");
      },
    );
  });
});
