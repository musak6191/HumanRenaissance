describe("artist commission applications", () => {
  it("logs in as an artist and sends a portfolio for an available commission", () => {
    cy.env(["ARTIST_EMAIL", "ARTIST_PASSWORD"]).then(
      ({ ARTIST_EMAIL: email, ARTIST_PASSWORD: password }) => {
        expect(email, "ARTIST_EMAIL must be configured").to.be.a("string").and.not.be.empty;
        expect(password, "ARTIST_PASSWORD must be configured").to.be.a("string").and.not.be.empty;

        cy.visit("/login");
        cy.get('input[name="email"]').type(email);
        cy.get('input[name="password"]').type(password, { log: false });
        cy.get('button[type="submit"]').click();

        cy.contains("h1", "Market").should("be.visible");

        cy.get("#market-title")
          .closest("section")
          .find("button.commission-item-button")
          .first()
          .should("be.visible")
          .click();

        cy.get('[role="dialog"]').should("be.visible");
        cy.get('[role="dialog"]')
          .contains("button", "Send Portfolio")
          .should("be.visible")
          .click();

        cy.get('[role="dialog"]')
          .find('[role="status"]')
          .should("be.visible")
          .and("not.be.empty");
        cy.get('[role="dialog"]').contains("button", "Send Portfolio").should("not.exist");
      },
    );
  });
});
