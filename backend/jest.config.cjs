module.exports = {
    testEnvironment: "node",
    transform: {
        "^.+\\.js$": "babel-jest"
    },
    testMatch: ["**/*.test.js"],
    transformIgnorePatterns: [
        "node_modules/(?!(uuid)/)"
    ],
    // Coverage configuration
    collectCoverageFrom: [
        "src/**/*.js",
        "!src/index.js",
        "!**/*.test.js"
    ],
    coverageReporters: ["text", "lcov", "cobertura"],
    coverageDirectory: "coverage",
    // CI-specific settings
    testTimeout: 10000,
    maxWorkers: "50%",
    // JUnit reporter for GitLab CI
    reporters: [
        "default",
        ["jest-junit", {
            outputDirectory: process.env.CI ? "/output" : ".",
            outputName: "junit.xml",
            classNameTemplate: "{classname}",
            titleTemplate: "{title}",
            ancestorSeparator: " › ",
            usePathForSuiteName: "true"
        }]
    ]
};