# New-survey reminder

`check-new-survey.sh` opens a `new-data` issue on GitHub when enkater.goteborg.se
publishes a survey year newer than the exported data. It runs locally because
the site answers 403 to GitHub Actions runners. It uses the `gh` login of the PalleKarlsson account.

Install (systemd user timer — daily February–April, weekly on Mondays otherwise):

```bash
ln -sf "$PWD"/scripts/systemd/forskoleenkaten-new-survey.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now forskoleenkaten-new-survey.timer
systemctl --user list-timers forskoleenkaten-new-survey.timer   # next run
journalctl --user -u forskoleenkaten-new-survey                 # past runs
```

The service's `ExecStart` assumes the repo is at
`~/storage/development/forskoleenkaten-gbg`; edit it if it lives elsewhere.
A missed check (machine off) runs at the next login. To also run while logged
out: `sudo loginctl enable-linger $USER`.
