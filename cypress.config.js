const { defineConfig } = require('cypress');

module.exports = defineConfig({
    // ✅ Disallow deprecated Cypress.env() — all code uses cy.task() / cy.env() instead
    allowCypressEnv: false,

    // ─── Public / non-sensitive values ──────────────────────────────────────────
    // Cypress.expose() makes these available synchronously via Cypress.expose('key')
    // Safe to expose: no secrets, just structural config
    expose: {
        serverPort: 3000,
        apiBase: '/api'
    },

    e2e: {
        baseUrl: 'http://localhost:3000',
        specPattern: 'cypress/e2e/**/*.cy.{js,jsx,ts,tsx}',
        supportFile: 'cypress/support/e2e.js',
        video: false,
        screenshotOnRunFailure: true,

        setupNodeEvents(on, config) {
            // ─── Secure token store ──────────────────────────────────────────────
            // Tokens (accessToken, refreshToken, etc.) are sensitive values.
            // They are kept in the Node/config process and NEVER hydrated into the
            // browser context, following the Cypress 15.10.0+ security model.
            const secureStore = {};

            on('task', {
                /**
                 * cy.task('set', { key: value, ... })
                 * Persist one or more sensitive values in the config process scope.
                 */
                set(keyValueMap) {
                    Object.entries(keyValueMap).forEach(([key, value]) => {
                        secureStore[key] = value;
                    });
                    return null; // tasks must return a value
                },

                /**
                 * cy.task('get', ['key1', 'key2'])
                 * Retrieve one or more sensitive values from the config process scope.
                 */
                get(keys) {
                    const result = {};
                    keys.forEach((key) => {
                        result[key] = secureStore[key] ?? null;
                    });
                    return result;
                }
            });

            return config;
        }
    }
});
