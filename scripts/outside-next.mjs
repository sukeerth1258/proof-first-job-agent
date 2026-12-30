// The worker and scripts run outside Next, where the "server-only" marker would throw.
import { registerHooks } from "node:module";
registerHooks({
  resolve: (specifier, context, next) => (specifier === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(specifier, context)),
});
