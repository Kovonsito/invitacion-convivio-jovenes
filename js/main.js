window.addEventListener('DOMContentLoaded', () => {
  const App = window.InvitacionApp;
  [
    App.music.initIntro,
    App.guest.initUrlParams,
    App.utils.initCopyButtons,
    App.rsvp.initRsvpActions,
    App.rsvp.syncGuestStatusFromSheet,
    App.countdown.initCountdown,
    App.snow.initSnow,
  ].forEach((init) => init());
});
