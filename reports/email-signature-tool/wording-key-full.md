# Email signature tool: the key sentences to approve first

The 30 items of `wording-key.md` in full (33 texts, because some items hold two). All are drafts and not approved. They are live on staging only. Ids match `wording.md`, which holds the other drafts.
{curly} parts are filled in by the page. **VERIFY** marks a fact not yet confirmed at the source; the tool says so on the page.

**What is true about storage:** a picture inside an email is sent coded, about 37% larger than the file, in every email (measured). **Unconfirmed:** whether Gmail counts it against the mailbox (Exchange Online does), which mail apps keep a pasted picture as a link, what mail services keep on disk, and whether Outlook sends Word's hidden data (it was absent from all 37 Outlook emails measured).

## Page title, tile and privacy

1. **W-T1** (`<title>` (the build adds " - Link To Card")): Free email signature generator with a size meter

2. **W-T2** (meta description): Make an HTML email signature for free, without an account. See its size in characters and bytes, and shrink a signature you already use. It runs in your browser: what you type is not sent to us.

3. **W-P1** (`<h1>`): Email signature generator.

4. **W-P2** (lead): Build a signature, see how big it is, and make an old one smaller. **Nothing you type, paste or pick here is sent to us:** the page does the work in your browser. No account.

5. **W-C1** (tile name (21 characters)): Email signature maker

6. **W-C3** (tile description (25, no digit, no full stop)): Build, measure and shrink

7. **W-D5** (privacy text): What you type, paste or pick is worked on in this browser tab, with your device's own memory. The page does not send it to us or to anyone else, and it does not save it: not on our server and not in your browser's storage. It leaves the page only when you copy or download it yourself. The page, and two helper files it loads when you first shrink a signature or pick a picture, come from our server like any web page, and our visitor statistics count page views. They do not include what you type.

8. **W-A7** (output promise, BUILD only): The signature has no link to us, no "made with" line and no tracking picture.

## The size meter

9. **W-M10** (per email, no pictures): About {linked} in each email, if your mail app sends the signature as built. This signature has no pictures.

10. **W-M13** (per email, picture added in the mail app, case 1): If your mail app puts the picture inside each email: about {embedded} in each email. A picture inside an email is coded into letters and digits for sending. That takes about 37% more room than the file, plus a few hundred bytes of header lines for each picture. This is for the file as this page made it.

11. **W-M14** (per email, picture added in the mail app, case 2): If your mail app keeps the picture on its own server and links to it: about {linked} in each email.

12. **W-M12** (per email, picture on a website, any mail app but Thunderbird): If your mail app keeps the picture as a link: about {linked} in each email. Making the picture smaller then changes loading time, not mailbox storage. If your mail app copies the picture into each email: about {embedded}. Thunderbird keeps the link unless you changed its settings. For other mail apps we have not confirmed which happens.

13. **W-M17** (where a storage saving on a linked picture would otherwise be expected): If your mail app keeps these pictures as links, shrinking them saves no mailbox storage: they are not inside your emails.

14. **W-M20** (yearly line (tagged "estimate")): At {n} emails a day on {d} days, this signature adds about {total} a year to your sent email, if every email carries it and you keep them all.

15. **W-M22** (share line (tagged "estimate")): That is about {percent}% of a {gb} GB mailbox.

16. **W-M23** (what the estimate is) **VERIFY**: This is arithmetic on your own numbers: the size added to each email, times the emails. It assumes every email carries the signature and that you keep your sent email. A mailbox has a storage limit and stored emails count toward it. How a mail service measures a stored email, and how many bytes it keeps on its disks, is not public, so the amount it counts can differ from this figure.

17. **W-M25** (recipients) **VERIFY**: Each reader who keeps the email stores about the same amount in their own mailbox.

18. **W-M26** (why "about"): "About" because parts are estimated: how your mail app wraps HTML and text for sending (we work it out for the usual method), and the header lines that come with each picture inside an email (we use {headerBytes} bytes, the middle value in emails we measured). The picture's own size inside an email is exact arithmetic. A third part cannot be estimated here: mail apps can re-write a signature when you paste it, which changes its size. We have not measured that for any mail app.

19. **W-M30** (heading and note of the size guide): Our size guide. These are our own recommendations, not rules of a mail service. The picture figures come from pictures we measured. The two HTML figures are round numbers we chose; they match two limits listed below.

20. **W-M40** (Gmail limit) **VERIFY**: 

21. **W-D7** (size text) **VERIFY**: A picture that travels inside an email is coded into letters and digits, which takes about 37% more room than the file, and it travels again with every email you send. Each copy counts against the storage of the mailbox it sits in: yours for sent email, and each reader's. A picture that is only linked adds just its address. So shrinking pictures saves mailbox storage only when they travel inside your emails. With a small picture the amounts are small. They become large when a full-size picture was pasted in: in our test, a 2.0 MB test picture used as it was would add about 2.8 MB to every email, and a copy made at twice the size it was shown at was under 6 KB.

22. **W-F4** (Does a smaller signature save storage?) **VERIFY**: When pictures travel inside your emails, yes: each email is smaller, in your sent email and in each reader's mailbox. The meter multiplies the size by the emails you say you send. When your mail app keeps pictures as links, they were never inside the emails, so making them smaller saves no mailbox storage; it only makes them load faster. How many bytes a mail service stores on its own disks is not public, and this page does not guess.

## Shrinking a signature

23. **W-S40** (options heading and hint): Make it smaller. Each step below is checked against the cleaned signature: if it would change how it looks in this browser, it is not applied. The clean-up itself is not checked this way: compare the preview with your original.

24. **W-S32** (clean-up note, Office): Hidden data from Word or Outlook was removed: {bytes}. This includes Outlook's own drawing instructions for pictures; the plain picture stays. We have not tested the result in Outlook for Windows (classic): a picture may come out at a slightly different size there. Check it before you use it.

25. **W-S62b** (per email, when it did): Added to each email after cleaning: about {after}. We give no before figure. {hidden} of this file is hidden data from Word or Outlook, and in the Outlook emails we measured Outlook did not send that data with each email. Removing it makes the file smaller and helps where characters are limited. It may not make your emails smaller.

26. **W-S36** (clean-up note, lost words): These words were inside parts that had to be removed: {text}.

## The picture

27. **W-B64** (option "mailapp" (the default; not offered for Thunderbird)): I add it in my mail app

28. **W-B65** (explanation): The signature gets a marked place for the picture. After you paste the signature into your mail app, you put the small picture there yourself, in three steps shown next to the copy buttons. Depending on the mail app, the picture is then kept on the mail service's server or placed inside every email you send. The meter shows both cases.

29. **W-A13** (the numbered box next to the copy buttons, only when the picture is added in the mail app (with a second "Download the small picture" button)): Your picture is added in three steps. 1. Download the small picture. 2. Copy the signature. 3. In your mail app, replace the words [Put your picture here] with the picture (steps below).

30. **W-B61** (option "hosted"): It is on a website: I have its address

31. **W-B62** (explanation): Put the small picture on a website you control and paste its address here. The signature then points to it. In mail apps that keep the link, the picture is not inside your emails and adds only its address. Some mail apps copy the picture into each email when you paste the signature; the meter shows both cases. Readers see a linked picture only if their mail app loads pictures from the web, and only while the file stays at that address.

32. **W-B67** (option "inline" (offered for Thunderbird only)): Inside the signature's code (Thunderbird)

33. **W-B68** (explanation): The picture is written into the signature's code. Thunderbird then sends it as an attachment in every message. Use "Copy the HTML" or the file download.
