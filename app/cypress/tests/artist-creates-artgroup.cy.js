function leaveCurrentArtGroupIfNeeded() {
  cy.get("main")
    .should("be.visible")
    .should(($main) => {
      expect($main.text()).not.to.include("Loading your art group...");
    })
    .then(($main) => {
    if ($main.text().includes("Join Artgroup")) {
      cy.contains("Join Artgroup").should("be.visible");
      return;
    }

    cy.get("#manage-members-title")
      .closest("section")
      .contains("button", "Manage")
      .click();
    cy.contains("h1", "Administrate members").should("be.visible");
    cy.contains("button", "Leave art group").click();

    cy.get('[role="dialog"]').then(($dialog) => {
      if ($dialog.text().includes("Leave this art group?")) {
        cy.wrap($dialog).contains("button", "Leave group").click();
      } else if ($dialog.text().includes("Choose next owner")) {
        cy.wrap($dialog).contains("button", "Choose next owner").click();
        cy.get('[role="dialog"]').contains("button", "Transfer and leave").click();
      } else {
        cy.wrap($dialog).contains("button", "Delete group and leave").click();
        cy.get('[role="dialog"]').contains("button", "Delete group").click();
      }
    });

    cy.contains("Join Artgroup").should("be.visible");
  });
}

describe("artist art group creation", () => {
  it("logs in as an artist and creates an art group from navigation", () => {
    cy.env(["ARTIST_EMAIL", "ARTIST_PASSWORD"]).then(
      ({ ARTIST_EMAIL: email, ARTIST_PASSWORD: password }) => {
        expect(email, "ARTIST_EMAIL must be configured").to.be.a("string").and.not.be.empty;
        expect(password, "ARTIST_PASSWORD must be configured").to.be.a("string").and.not.be.empty;

        const artStyle = `Cypress Art ${Date.now()}`;

        cy.visit("/login");
        cy.get('input[name="email"]').type(email);
        cy.get('input[name="password"]').type(password, { log: false });
        cy.get('button[type="submit"]').click();

        cy.contains("h1", "Market").should("be.visible");
        cy.get('button[aria-label="Open navigation menu"]').click();
        cy.get('nav[aria-label="Main navigation"]')
          .contains("button", "Artgroup")
          .click();

        leaveCurrentArtGroupIfNeeded();
        cy.contains("Join Artgroup").should("be.visible");
        cy.get('button[aria-label="Create an art group"]').click();

        cy.contains("h1", "artstyle").should("be.visible");
        cy.contains("label", "Artstyle:").find("input").type(artStyle);
        cy.get('button[aria-label="Continue"]').click();

        cy.contains("h1", "interests").should("be.visible");
        ["Illustration", "Digital painting", "Character design"].forEach((interest, index) => {
          cy.contains("label", `Interest ${index + 1}:`).find("input").type(interest);
        });
        cy.get('button[aria-label="Continue"]').click();

        cy.contains("h1", "join").should("be.visible");
        cy.get('input[name="visibility"][value="public"]').check();
        cy.get('button[aria-label="Continue"]').click();

        cy.contains("h1", "logo").should("be.visible");
        cy.get('canvas[aria-label="Draw your art group logo"]').then(($canvas) => {
          const canvas = $canvas[0];
          const bounds = canvas.getBoundingClientRect();
          const x = bounds.left + bounds.width / 2;
          const y = bounds.top + bounds.height / 2;

          cy.stub(canvas, "setPointerCapture");
          cy.wrap($canvas)
            .trigger("pointerdown", { pointerId: 1, button: 0, clientX: x, clientY: y })
            .trigger("pointermove", { pointerId: 1, button: 0, clientX: x + 24, clientY: y + 24 })
            .trigger("pointerup", { pointerId: 1, button: 0, clientX: x + 24, clientY: y + 24 });
        });

        cy.get(".artgroup-logo-clear").should("be.enabled");
        cy.get('button[aria-label="Create art group"]').click();
        cy.contains("h1", artStyle).should("be.visible");

        cy.get("#manage-members-title")
          .closest("section")
          .contains("button", "Manage")
          .click();
        cy.contains("h1", "Administrate members").should("be.visible");
        cy.contains("button", "Leave art group").click();
        cy.get('[role="dialog"]').contains("button", "Delete group and leave").click();
        cy.get('[role="dialog"]').contains("h2", "Delete").should("be.visible");
        cy.get('[role="dialog"]').contains("button", "Delete group").click();

        cy.contains("Join Artgroup").should("be.visible");
      },
    );
  });
});
