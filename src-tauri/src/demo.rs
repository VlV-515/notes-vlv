//! Fictional notes for tests by hand and for screenshots. Only in development builds.

use crate::error::Result;
use crate::models::Place;
use crate::store::Store;

pub fn fill(store: &mut Store) -> Result<()> {
    let personal = store.save_folder(None, "Personal", None)?;
    let travel = store.save_folder(None, "Travel", Some(&personal))?;
    let recipes = store.save_folder(None, "Recipes", None)?;
    let notes = [
        (Some(&recipes), "# Pizza dough\n\n500 g flour, 325 g water, 10 g salt.\n\n1. Mix\n2. Rest for **24 hours**\n3. Bake"),
        (None, "# Books to read\n\n- Three from the library\n- One from the shelf"),
        (Some(&personal), "# Garden ideas\n\nLavender by the window.\n\n> Water it only once a week."),
        (Some(&travel), "# Packing list\n\n- [ ] Jacket\n- [ ] Charger\n- [x] Sunscreen"),
        (
            Some(&travel),
            "# Trip to Oaxaca\n\nFour days in **November**, without *rushing*.\n\n## Before leaving\n\n- [x] Book the hotel\n- [x] Buy the bus tickets\n- [ ] Download the [map](https://example.com)\n\n> Try the black mole at the market, stall 14.",
        ),
    ];
    let mut last = None;
    for (folder, text) in notes {
        let id = store.create_note(&folder.map_or(Place::All, |id| Place::Folder(id.clone())))?;
        store.save_note(&id, text, None)?;
        last = Some(id);
    }
    store.pin_notes(&Vec::from_iter(last), true)
}
