<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mizanshk/second-unit/main/.github/name-dark.svg">
  <img src="https://raw.githubusercontent.com/mizanshk/second-unit/main/.github/name.svg" alt="Second Unit" height="34">
</picture>

Your agent makes a video of your web app or website, filmed through a real camera lens. Then you change it by hand: camera, focus, light, cuts and score.

https://github.com/user-attachments/assets/172797c7-47c2-4e80-9a19-86c3f0b8cadc

## Start

```
npx second-unit
```

This adds the video tools to Claude Code and Codex if you have them, with two skills that teach your agent how to direct a video and how to review one. Then it opens the studio in your browser. Start a new session with your agent in the folder of your project and say:

> Make a video of this project with Second Unit

The video appears in the studio while your agent works on it. For any other agent that takes MCP servers, `npx second-unit connect` shows what to add.

To try the controls on a page of yours first, add its address:

```
npx second-unit localhost:3000
```

This films a first take of that page and opens the studio on it. Any web address works, and so does an HTML file or a folder with a site in it, like `.` for the one you're in.

## What you need

- A Mac
- Node 22 or newer
- Google Chrome, which films the pages
- ffmpeg, which makes the pictures and the videos: `brew install ffmpeg`

## Where things are

Your videos are in `Movies/Second Unit`. The studio runs on your computer and doesn't send your work anywhere. Your agent does see pictures of your pages and your video while it works on them.

A rendered video ends with a small "Made with Second Unit" tag in the corner. You can turn it off in the Render panel.

The studio's typeface, Switzer, loads from Fontshare. When you're offline you get Geist instead, which comes with the studio.

## Update

```
npx second-unit@latest
```

This updates the skills too. If you changed one, yours stays as it is.

## Remove

```
claude mcp remove --scope user second-unit
codex mcp remove second-unit
```

This leaves your videos alone. The skills are the folders `second-unit` and `review-video`, in `.claude/skills` for Claude Code and in `.agents/skills` for Codex. The studio's settings and sign-ins are in `Library/Application Support/Second Unit`, in files that only your user account can read. Delete that folder too if you want everything gone.

## From the source

```
npm install
npm run studio
```

Run this way, the studio keeps your videos in the folder `films` next to the code.

## Licence

You can use Second Unit for any work, change it and pass it on. You can't use it to make a product that competes with it. The full terms are in [LICENSE](LICENSE) (PolyForm Shield 1.0.0).
