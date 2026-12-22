// dev.js: development switches. Keep DEMO false in anything you install for real use.
// DEMO: true → no 511 requests; every queried stop gets made-up departures DEMO_MIN minutes from now
// (live except the third), for emulator screenshots without spending the 511 budget.
// SEED_FAVS: favorites used until the settings page saves some. Empty: the repo is public.
module.exports = {
  DEMO: false,
  DEMO_MIN: [3, 9, 17, 30],
  SEED_FAVS: []
};
