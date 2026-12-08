import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.hourly("prune used webhook signatures", { minuteUTC: 0 }, internal.automation.pruneSignatures);

export default crons;
