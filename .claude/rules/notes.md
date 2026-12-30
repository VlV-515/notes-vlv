# Safety of the notes

Losing what someone wrote is the worst bug this app can have. Showing it to others is the second.

- A change that replaces a text goes through `Store::save_note` or keeps a version first. Work with
  more than one table goes in a transaction.
- Undo steps, versions, images, tags and links of a locked note are as private as its text. Anything
  new that is derived from a text has to be removed or encrypted when the note is locked.
- The password, the recovery key and what notes say never go to a log, an error or the terminal.
- Images, versions and notes from a file are checked in Rust before they are stored. Text from a
  note is never put in the page as HTML.
- A change to the tables needs a new `VERSION` and a step from the previous one, with a test that
  opens a file of the previous version.
- The only network use is `update.rs`. An update is installed only with a valid signature, after
  saving. Never weaken that, and never put the private key in the repository or in a log.
- Never test over the real notes. Tests use temporary folders.
