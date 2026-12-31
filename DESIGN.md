# Second Unit design system

Read this before you build or change anything people see in the studio. The page `/system.html` shows all of it with live examples. You can open it while the studio runs with `npm run studio -- --dev`. It takes its words from this file, so keep the way the lists are written. The values are in `studio/src/styles.css`.

## Rules

1. **Stay on the design system.** Use the buttons, colours, text sizes and corners on this page. If a screen needs something that isn’t here, add it here first and use it from here. That’s also why no text is smaller than 12 px: there’s no smaller size to pick. The one exception is the question mark in the dot of an annotation, which is drawn like an icon.
2. **Never put more than one primary call to action on a page or in a section.** With two, people don’t know what to do first. Here the primary one is the filled button: Render on a video’s page, and “Render Take 2” in the Render panel.
3. **Use one icon style everywhere, colour included.** Icons are outlines, and they’re all the same grey. An icon only gets brighter while you hover over it or while it’s switched on. Four are filled: play, skip, the keyframe diamond, and the star on a take you’ve starred.
4. **Keep it flat.** Only things that open on top of the page have a shadow: menus, windows and tooltips. Buttons, sliders and switches never do.
5. **Corners are concentric.** A rounded box inside another one gets the outer corner minus the gap between them. A row has 10 px corners, so a text field 4 px inside it gets 6 px. From a gap of 10 px on, the inner box keeps its own corner.
6. **Leave out whatever tells people nothing new.** That goes for lines, marks and sentences. If the screen already shows it, don’t say it again. Anything extra is visual noise.
7. **The logo is always one flat colour.** Never put a gradient inside the U.
8. **Show pictures of someone’s page in their own colours, with nothing darkening them.** A darker picture looks like a different page. The scene strip shows the page as it is, and a scene’s name stands on a small tag.
9. **Give each thing one icon, in one size, and use it everywhere.** All keyframes look the same, and so do all clicks. When everything is consistent, people learn it once and know it everywhere. Only make two things look different for a good reason: a click has a ring around the arrow, a stop without a click has none.

## Copy

- **Use the word people already know.** “Entire video” is clear, “Range” isn’t. Nobody should have to learn a new word for something they already know.
- **Give each thing one name, and use it everywhere.** It’s an “annotation” in buttons, menus, tooltips and messages, never a “note”. What you make is a “video”, never a “film”. Music is the “score”, never the “song”. The studio “records” a page. “Film” is only a verb, for what the camera does, as on the button “Film this”. Two names look like two things. If you rename something, change every place.
- **Every row has a label on the left that makes sense on its own.** “Page corners” says what it’s about, “Corner radius” doesn’t.
- **A tooltip says what you’ll see happen.** The one on Roll says “Leans the camera to the left or right”. On an icon, it gives the name and the shortcut. If it adds nothing, leave it out.
- **Only show numbers people can rely on.** We can’t predict how long a render takes, so Render doesn’t show a time.
- **A toast is short and to the point.** It says what happened, then what to do, in two short sentences at most. It’s on screen for a few seconds, so people have to get it at a glance. It only has a button if there’s something to do right there, like Undo. Only a message with a command to copy may have a third sentence. A hint says one thing.

## Layout

- **A section only holds rows that its heading describes.** Everything under Page is about the page, so the length of the video isn’t there.
- **Menus, windows and small panels are as big as what’s in them.** Don’t leave empty space. If the size changes, it changes smoothly, so nothing jumps.
- **Line up what people see.** Titles, labels, values and icons share one line on the left and one on the right. For an icon, its drawing stands on that line. The button around it only gets a fill on hover, so at rest people only see the drawing. In a panel the line is 24 px from the edge. In Settings it’s 16 px, because that looks even beside the round buttons, which end at 10 px.
- **Long names stay on one line and end in “…”.** The name of something on a page can be a whole sentence.
- **Where a picture belongs, there’s always one.** If a take can’t be read, a crossed-out image stands in its place. A page that shows an error has a picture too. An empty spot looks like a bug.
- **In a box you write in, the trash icon stands alone at the bottom left.** Cancel and Save are on the right, so nobody deletes something they meant to save. The box for an annotation is built like this.
- **A long list fades where there are more rows.** The side panel and the list of takes have no scrollbar, so without the fade they look finished. At the end nothing fades.

## Interaction

- **Anything you can use reacts when you hover over it.** That’s how people know it’s interactive. A slider row fills, and a row you click gets a brighter label.
- **Hovering shows exactly what a click will do.** On the timeline, the line under the pointer is where the playhead will land.
- **An outline shows exactly what’s selected.** It sits right on the edge and follows the corners. If it leaves a gap around the whole page, it looks as if part of the page isn’t selected.
- **Toasts and hints always come from the bottom.** A toast stands at the bottom of the page, so it never covers the picture. A hint stands at the bottom of the picture it’s about. When they’re always in the same place, people get used to the product faster and find it easier to use.
- **Things that look the same do the same.** A chevron that points to the side always opens a submenu, like Open video. Text that only says something, like the version in Settings, never looks like a button.

## Motion

- **Keep it to one simple movement.** When scenes load, one sweep runs across them. There are no particles or other effects.
- **Never make content wait for an animation.** Scenes show up as soon as they’ve loaded.
- **Marks that people measure against stand still.** In a slider row the marks stay where they are, and only the fill moves. Being easy to use comes before a fancy effect: everything needs a use to earn its place.

## Buttons

- **Filled** `<Button kind="filled">`: The primary call to action. One on a page, and one in a window that opens on top.
- **Grey** `<Button kind="grey">`: Every other button with a label.
- **Plain** `<Button kind="plain">`: For actions beside a grey or filled button. It turns grey when you hover. With `bright` its label stands out more, like Save in the top bar.
- **Icon** `<Button kind="icon">`: For actions people know by their icon, like undo. The tooltip says the name. If it turns something on and off, like Loop, add `lit`: the icon is bright while it’s on.
- **Choice** `<Choice>`: Picks one of two to four options.
- **Add** `<AddButton>`: Adds another one, like an image in Background or a scene on the timeline.

## Controls

- **A number** `<SliderRow>`: A slider. You drag the row or type the number. It’s the only row that fills when you hover, because it’s the only one you can drag.
- **One of two to four options** `<ChoiceRow>`: The words side by side, with a line under the one you picked. In windows and in the top bar it’s the pill shown under Buttons.
- **One of five or more options** `<ListRow>`: The row shows the one you picked. Clicking it opens a menu with all of them. Fewer options go here too when their words don’t fit side by side.
- **On or off** `<SwitchRow>`: A switch. You can click anywhere on the row.
- **Text** `<TextRow>`: You type in the row. Enter keeps what you typed, and Escape puts the old text back.
- **A colour** `<ColourRow>`: Clicking the row opens the colour picker.
- **A point on the page** `<PointRow>`: Shows what you picked. The button lets you pick something else on the page.
- **Several values that belong together** `<OpenRow>`: The row shows the main one. Clicking it opens all of them.

## Menus, windows and boxes

- **Menu** `<Menu>`: A list of actions or options. Every line in it is a `<MenuRow>`.
- **Menu beside a menu** `<Beside>`: Opens next to the line you’re on, like Open video. Lists belong here, and windows are for settings.
- **Take, video or file** `<Item>`: A small picture, a name and a second line. If it can’t be read, a crossed-out image stands in place of the picture. The buttons at the end stay the same grey as other icons.
- **Setting** `<Setting>`: A name on the left and its control on the right. If it’s a switch, use `<SettingSwitch>`. If the line only says something, like the version, add `quiet`.
- **Close** `<Shut>`: The X at the top right of a window or of a panel with a heading, and at the end of a message that stays until you close it.
- **Text box** `<TextBox>`: For more than one line of text, like an annotation.
- **Section** `<Section>`: A part of the side panel under a heading that opens and closes it.
- **Empty page** `<Nothing>`: Shows a picture, says what happened, and tells you what to do next.

## Corners and spacing

- **Panel, menu, window** `of-panel`: 16 px.
- **Row, message, picture** `of-row`: 10 px.
- **Text field, tooltip** `of-field`: 6 px.
- **Label on the timeline** `of-label`: 4 px.
- **Button, choice, key, colour** `of-pill`: Fully round.
- **Space inside the edge of a panel, menu or window** `room`: 10 px.

## Colours

### Text and icons

- `text`: Values, names, anything switched on. Not for: Icons next to grey icons. Use text-2.
- `text-2`: Labels and icons.
- `text-key`: Units, keys, placeholders, the second line in a list.
- `text-3`: Section headings, times, anything switched off.
- `text-off`: Anything disabled.
- `on-solid`: The words on a filled button.

### Fills

- `bg`: The window behind everything.
- `panel`: The side panel, the timeline, and the frame around the video.
- `panel-solid`: The same colour as the panel, but not see-through.
- `row`: Rows, grey buttons, the empty timeline, and anything that’s still loading.
- `track-solid`: The same colour as a row, but not see-through.
- `hover`: A row or a take you’re hovering.
- `on`: The filled part of a slider, a menu item you’re hovering, text fields.
- `press`: A grey button you’re hovering, anything held down or open.
- `chip-solid`: A text field inside a row, the time at the playhead, and small chips on the timeline.
- `float`: Menus, windows and tooltips.
- `behind-window`: Dims the page behind a window.
- `solid`: The filled button, a switch that’s on, the selected keyframe, the word you picked in a row.
- `solid-hover`: The filled button while you hover.
- `solid-off`: Keyframes you haven’t selected, the zoom handle.

### Edges and shadows

- `edge`: Around panels and pictures.
- `edge-on`: Around the selected chip, or a value.
- `edge-picture`: Around small colour and picture tiles.
- `field`: Around a text field.
- `field-on`: Around a text field while you type.
- `float-edge`: Edge and shadow of menus, windows and tooltips. Not for: Controls. They stay flat.

### On a picture

- `white`: Outlines on a picture, and whatever is selected there. An annotation’s outline is `noted`. Not for: Panels. It stays white in light mode, so use solid.
- `black`: Marks on a light picture, like the outline of a keyframe. Not for: Panels. It stays black in dark mode, so use text.
- `rim`: A thin light line on a picture.
- `ring`: A thin dark line around a mark, so it shows on a white page.
- `veil`: Dims part of a picture, like everything outside the crop.
- `in-focus`: The part of the page that’s in focus.
- `snap`: The line that shows up when a keyframe snaps to something.
- `noted`: The outline of what an annotation is about.
