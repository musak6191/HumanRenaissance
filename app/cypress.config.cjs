const { defineConfig } = require("cypress");

module.exports = defineConfig({
  e2e: {
    baseUrl: "http://localhost:5173",
    specPattern: "cypress/tests/**/*.cy.js",
    env: {
      COMMISSIONER_EMAIL: process.env.COMMISSIONER_EMAIL,
      COMMISSIONER_PASSWORD: process.env.COMMISSIONER_PASSWORD,
    },
    setupNodeEvents(on, config) {
      // implement node event listeners here
    },
  },
});
