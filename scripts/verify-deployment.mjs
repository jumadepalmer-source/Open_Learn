import { loadEnvironment } from "../backend/lib/environment.mjs";
import { deploymentIssues } from "../backend/lib/deployment-environment.mjs";
loadEnvironment();
const issues = deploymentIssues(process.env);
if (issues.length) {
  console.error("Production deployment configuration is incomplete:");
  issues.forEach((issue) => console.error(`- ${issue}`));
  process.exitCode = 1;
} else
  console.log(
    "Vercel web/API deployment configuration is ready. Secret values were not printed.",
  );
