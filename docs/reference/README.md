# Core contract references

These schemas are executable dependencies of the plugin's parsers. Keep their paths and contents intact unless deliberately updating the matching Core contract.

| Reference | Consumer |
| --- | --- |
| [Architecture report v1](architecture-report.schema.json) | Legacy Core v0.3.x architecture JSON |
| [Doctor report v1](doctor-report.schema.json) | Doctor JSON |
| [Core Data schemas and provenance](core-data/README.md) | Capabilities and Live v1 |
| [Core license](CORE-LICENSE) | License of copied Core contracts |

The legacy architecture and Doctor v1 schemas were supplied with the Core v0.3.0 integration. Its verification baseline is Core v0.3.0 at `5a6694c5a06fb78adc08ab61215922e953a9368d`. The Core Data schema-copy revision and the later Live acceptance revision are recorded separately in the [schema provenance](core-data/README.md) and [integration reference](core-integration.md); they are not interchangeable version numbers.

[Integration and CLI reference](core-integration.md) · [Third-party notices](../../THIRD_PARTY_NOTICES.md).
