const LEAD_STAGES = new Set([
  "new",
  "contacted",
  "booked",
  "no-show",
  "showed",
  "won",
  "lost"
]);

const TERMINAL_FOLLOWUP_STAGES = new Set(["booked", "showed", "won"]);

module.exports = {
  LEAD_STAGES,
  TERMINAL_FOLLOWUP_STAGES
};
