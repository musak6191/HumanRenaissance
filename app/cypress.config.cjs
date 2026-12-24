const { defineConfig } = require("cypress");

module.exports = defineConfig({
  e2e: {
    baseUrl: "http://localhost:5173",
    specPattern: "cypress/tests/**/*.cy.js",
    env: {
      COMMISSIONER_EMAIL:"a@b.de",
      COMMISSIONER_PASSWORD: "test123",
      ARTIST_EMAIL: "a@e.de",
      ARTIST_PASSWORD: "test123"
    },
    setupNodeEvents(on, config) {
      // implement node event listeners here
    },
  },
});
