# Writing and publishing blog posts on the AIxAIoT website

*Last updated: 12 December 2026. The newest copy of this guide is always in the website's files at `docs/BLOG-GUIDE.md`. `npm run update` (Part 2) downloads it along with everything else.*

You write posts in an editor that runs in your web browser, on your own computer. When a post is ready, you press **Publish**. It goes to the site administrator, who approves it, and it appears on the website a minute or two later.

**What happens to a post**

1. **Write.** You write and preview the post in the editor. Drafts are saved on your computer only.
2. **Publish.** You press Publish, and the post is sent to GitHub, where the website's files are kept.
3. **Approve.** The site administrator reviews the post and approves it.
4. **Live.** The website rebuilds itself and the post appears on the blog.

**Contents**

1. [One-time setup](#part-1--one-time-setup-about-20-minutes)
2. [Every time you write](#part-2--every-time-you-write)
3. [Writing a post](#part-3--writing-a-post)
4. [Publishing](#part-4--publishing)
5. [Using your own domain](#part-5--using-your-own-domain)
6. [If something goes wrong](#part-6--if-something-goes-wrong)
7. [Formatting cheat sheet](#formatting-cheat-sheet)

---

## Part 1 — One-time setup (about 20 minutes)

Do this once on the computer you will write on. You need your GitHub account, the same one that has access to the website's files on GitHub (`fltanveer/aixai-update`).

### 1.1 Install three programs

| Program | What it is for | Mac | Windows |
|---|---|---|---|
| **Node.js** (the "LTS" version) | Runs the editor | [nodejs.org](https://nodejs.org): download the LTS installer and open it | Same |
| **Git** | Downloads the website's files and sends your posts | Open **Terminal** (see 1.2) and type `git --version`. If a box asks you to install "command line developer tools", click **Install**. | [git-scm.com/download/win](https://git-scm.com/download/win): download and install, keeping all the default options |
| **GitHub CLI** | Signs you in to GitHub | [cli.github.com](https://cli.github.com): download the macOS installer and open it | [cli.github.com](https://cli.github.com): download the Windows installer and open it |

### 1.2 Open the command window

You type the commands in this guide into a command window. Type each command exactly as shown, then press **Enter**.

- **Mac:** press `⌘ Space`, type **Terminal**, and press Enter.
- **Windows:** press the Windows key, type **Command Prompt**, and press Enter. Use Command Prompt, not PowerShell.

If you installed a program while the window was already open, close the window and open a new one.

### 1.3 Sign in to GitHub

```
gh auth login
```

Answer the questions with the arrow keys and Enter:

- **Where do you use GitHub?** → `GitHub.com`
- **Preferred protocol?** → `HTTPS`
- **Authenticate Git with your GitHub credentials?** → `Yes`
- **How would you like to authenticate?** → `Login with a web browser`

The command window then shows a one-time code. Press Enter, and your browser opens. Paste the code there and approve.

### 1.4 Tell Git your name

Your name is attached to each post you send, so the administrator can see who wrote it. Use your own name and email:

```
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

### 1.5 Download the website

These commands put the website in a folder called `aixai-update` in your home folder. A new command window already starts in the home folder.

```
gh repo clone fltanveer/aixai-update
cd aixai-update
npm install
```

`npm install` takes a minute or two and prints a lot of text. That is normal.

Setup is done.

---

## Part 2 — Every time you write

**1. Open the command window and go to the website folder.**

Mac:

```
cd ~/aixai-update
```

Windows:

```
cd %USERPROFILE%\aixai-update
```

**2. Get the latest version.**

```
npm run update
```

This brings in posts the administrator has approved, and any changes to the website or to this guide. When it finishes it says **✓ Updated** or **✓ Already up to date**.

**3. Start the editor.**

```
npm run admin
```

Wait until you see the word **Ready**, then open this address in your browser:

> **http://127.0.0.1:3000/admin**

Keep the command window open while you write, because the editor runs in it. When you finish, click the command window and press **Ctrl + C** to stop the editor. Use Ctrl, not ⌘, on Mac as well.

The editor only works on your computer. Nobody else can open it, and it is not part of the public website.

---

## Part 3 — Writing a post

### The posts page

![The posts page lists every post with its status](blog-guide/01-posts.png)

Every post is listed with its status:

| Status | Meaning |
|---|---|
| **Draft** | Saved on your computer only |
| **Not published** | Ready, but not sent yet |
| **In review** | Sent, and waiting for the administrator to approve it |
| **Published** | On the live website |
| **Unpublished changes** | On the website, and you have edited it since. Publish again to send the changes. |

Click a post to edit it, or click **New post**.

### A new post

![An empty new post](blog-guide/02-new-post.png)

1. **Title.** Click *Post title* and type.
2. **Description.** One or two sentences, up to 160 characters. It appears on the blog page, in Google results, and when someone shares the link.
3. **Text.** Write in the large box (see "Formatting" below).
4. **URL.** Filled in from the title. You can change it until the post is published. After that it stays fixed, so links to the post keep working.
5. **Date.** Today, unless you change it. Posts are listed newest first.
6. **Topic.** A one- or two-word label, such as *Framework*. Reuse an existing topic when it fits. Earlier topics are suggested as you type.

![A post being written](blog-guide/03-writing.png)

### Formatting

The text uses simple marks for formatting, called Markdown. You can type them yourself, or select text and use the buttons:

![The formatting buttons](blog-guide/04-toolbar.png)

| Button | What you type | What readers see |
|---|---|---|
| **H2** | `## Section heading` | A section heading. These also build the post's table of contents. |
| **H3** | `### Smaller heading` | A smaller heading inside a section |
| **B** | `**bold**` | **bold** |
| **I** | `_italic_` | *italic* |
| **Link** | `[link text](https://example.com)` | a clickable link |
| **• List** | `- item` | a bullet list |
| **1. List** | `1. item` | a numbered list |
| **Quote** | `> text` | a large pull quote |

Leave an **empty line between paragraphs**. A single line break does not start a new paragraph.

Keyboard shortcuts: **Ctrl+B** bold, **Ctrl+I** italic, **Ctrl+K** link, **Ctrl+S** save. On Mac, use ⌘ instead of Ctrl.

### Images

**Cover image.** In the right-hand column, click **Upload cover image**. It appears at the top of the post and when the link is shared. Then fill in **Alt text**: a short description of the picture, for people who cannot see it.

![The cover image with its alt text](blog-guide/05-cover.png)

**Images inside the text.** Put the cursor where the image should go. Then click **Image**, or drag a picture into the text box, or paste one. The editor inserts a line like the one below. Replace *Describe the image* with a short description.

![An image inserted into the text](blog-guide/06-inline-image.png)

PNG, JPEG, WebP, AVIF, GIF and SVG images work, up to 15 MB each. A photo around 2000 pixels wide is plenty.

### Save and preview

Press **Save draft** (or Ctrl+S) often. The editor also checks your text when you save (see Part 6).

![Saved](blog-guide/07-saved.png)

Click **Preview** to see the post exactly as it will look on the website.

![The preview tab shows the real post page](blog-guide/08-preview.png)

---

## Part 4 — Publishing

1. Press **Publish** and confirm.
2. A GitHub page opens in your browser. Press the green **Create pull request** button. This is your request to put the post on the website.
3. The editor shows **In review**:

   ![Sent for review](blog-guide/09-sent-for-review.png)

4. The administrator gets a notification, reviews the post and approves it. The post is live **a minute or two later**.
5. The posts page shows **Published** once it is live. The posts page checks GitHub each time you open it.

![A post waiting for approval on the posts page](blog-guide/10-posts-in-review.png)

If the GitHub page did not open, or you closed it before pressing the button, open the post again and click **Pull request page ↗** under its status.

**Changing a published post.** Open it, make your changes, and press **Update live post**. Then press **Create pull request** again on the GitHub page if it asks. The change goes through the same approval.

**Taking a post down.** Open it and click **Unpublish** at the bottom of the right-hand column. **Delete post** removes it completely. Both go to the administrator for approval, the same way as publishing.

---

## Part 5 — Using your own domain

The website is hosted on **Vercel** and managed by your site administrator. Your domain is the web address you own, such as `yourcompany.com`. Pointing it at the website takes four steps:

1. **Send your domain name to the administrator.** Also say where you bought it (GoDaddy, Namecheap, Cloudflare, Google/Squarespace, etc.).
2. **The administrator adds it to the website** and sends you a short list of **DNS records**. Usually that is one **A** record for `yourcompany.com` and one **CNAME** record for `www.yourcompany.com`, each with a value to copy.
3. **Add those records where you bought the domain.** Sign in there, open **DNS settings** for the domain, and add each record exactly as given (type, name and value). If there is already an **A** record for `@` or a **CNAME** record for `www`, edit it to the new value or delete it, so there is only one of each.
   Do **not** change the domain's "nameservers" unless the administrator asks you to.
4. **Wait.** It usually works within an hour, and can take up to 48 hours. The secure padlock (https) is set up automatically. Tell the administrator when you have added the records, and they will confirm when the domain is live.

---

## Part 6 — If something goes wrong

Error messages appear in the right-hand column, above **Publish**. For example, a text error:

![A text error, with a link to the line that causes it](blog-guide/11-error.png)

| What you see | What to do |
|---|---|
| **"The post body is not valid MDX (line 3)…"** | Some characters have a special meaning in the text box. Click **Show line 3** to jump to the problem. A `{` or a `<` that is meant as plain text must be written as `\{` or `&lt;`, for example `Prices start at \{100`. |
| **"Git does not know your name and email yet"** | Do step 1.4, then press Publish again. |
| **"Could not reach GitHub"** | Check the internet connection and press Publish again. Your post is still saved. |
| **"GitHub refused the post"** | Run `gh auth login` again (step 1.3). If it still fails, send the message to the administrator. |
| **`npm run update` says "Could not update automatically"** | Send the message it shows to the administrator. Your posts are not affected. |
| **`npm run update` says some files "were saved here"** | The administrator changed a post you also had on your computer. Their approved version is now in the editor, and your copy was kept in the folder shown, in case you need anything from it. |
| **"command not found" / "is not recognized"** for `npm`, `git` or `gh` | That program is not installed, or the window was open while you installed it. Close the command window, open a new one, and try again. If needed, install the program again (step 1.1). |
| **"address already in use"** when starting the editor | The editor is already running in another command window. Use that one, or close it first. Restarting the computer also fixes it. |
| **Windows: "running scripts is disabled on this system"** | You are in PowerShell. Use **Command Prompt** instead (step 1.2). |
| **The browser says it can't connect to 127.0.0.1** | The editor is not running. Do step 3 of Part 2, and wait for **Ready**. |
| **Anything else** | Take a screenshot of the editor and of the command window, and send both to the administrator. |

---

## Formatting cheat sheet

```
## Section heading

### Smaller heading

A paragraph. Leave an empty line before the next one.

**bold**   _italic_   [link text](https://example.com)

- bullet point
- bullet point

1. numbered point
2. numbered point

> A pull quote.

![Describe the image](/assets/img/blog/my-post/photo.jpg)
```
