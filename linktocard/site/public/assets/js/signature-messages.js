// /tools/email-signature-generator: every sentence the page script writes that is not an install step, by its
// wording id (reports/email-signature-tool/wording.md). The install steps are in signature-guides.js; the sentences
// that never change are written in the page file itself.
//
// Each entry is the draft of the wording file, unchanged, with two kinds of placeholder: {name} for a value the page
// works out, and {name} where the wording file has a [[signature.name]] token, because a sentence the script writes
// takes its limits from the `limits` object (the SIGNATURE object of src/config.ts), never from a number written
// here. Notes to the owner in the wording file (VERIFY AT SOURCE markers, "Draft:") are not part of what a visitor
// reads and are left out; where the wording file gives a "wording until verified", that is the one used.
//
// Several entries hold a list of short items separated by " / " (labels, band words, reasons): part() picks one.
//
// Ids marked "added" were missing from the wording file; they are drafts of lane 3, listed in its report for the
// owner, like every other sentence here. Round 2 (spec-round2.md, wording.md "Round 2") to round 6 (spec-round6.md,
// wording.md "Round 6"): where a draft was changed, the latest text is the one here; none of it is approved.
//
// Counts (spec-round2.md 1.11): a sentence never writes "{n} things" itself. A count is either a fragment chosen by
// counted() from the number ("1 character", "2 characters": W-N1 to W-N16), or the sentence has a singular form of its
// own (W-L4s ... W-S38s) that counted() picks for 1. bytesPart() does the same for "{bytes} of this file is / are".

import { formatBytes } from './signature-meter.js';

export const MESSAGES = Object.freeze({
  // The preview
  'W-P3': 'Preview of your signature',
  'W-P13': 'The picture is shown here so you can judge the look. It is not part of what you copy: you add it in your mail app.',
  'W-P14': 'Shown at {percent} to fit this box. The signature itself keeps its size.',

  // BUILD: errors and notes next to a field
  'W-B11': 'Type your name.',
  'W-B12': 'This does not look like an email address.',
  'W-B13': 'This is not a web address the signature can link to. Use one such as example.com/page.',
  'W-B14': 'This address must start with https://.',
  'W-B15': 'This is longer than {max} characters.',
  'W-B16': 'This number has no link, because it is not a plain phone number (for example it holds letters, an extension or "(0)"). It is shown as text, so that the link cannot call a wrong number.',
  'W-B24': 'Fill in both the text and the web address, or leave both empty.',
  'W-B29': 'This is not a {network} address. Put other links under Other.',
  'W-B70': "Paste the picture's https address to switch on the copy buttons, or choose another way to add the picture.",
  'W-B76': 'This looks like an SVG, WebP or AVIF picture. Not every mail app shows these. Use a PNG or JPEG.',
  'W-B82': 'Write the colour as # and six digits or letters from a to f, for example #2563eb.', // added
  'W-B83': 'Fill in both the name and the web address, or leave both empty.', // added
  // Picture links (spec-round6.md 2.4): the note under a converted Google Drive or Dropbox address, the three refusals of
  // a link that cannot show a picture, and the service names ({service}: one item of the " / " list W-B96).
  'W-B85': 'Recognised as a {service} link. The signature uses this address for the picture:',
  'W-B86': 'In Google Drive, share the file with "Anyone with the link".',
  'W-B87': 'In Dropbox, set the link so that anyone who has it can see the file.',
  'W-B88': 'Google does not document this address for pictures in emails, so it may stop working without notice.',
  'W-B89': 'If you delete the file or stop sharing it, the picture can stop showing, also in emails you have already sent.',
  'W-B90': 'Upload the small picture from "Download the small picture" above, not your original file.',
  'W-B91': 'Open the picture address',
  'W-B92': 'and check it in a private window: if you see the picture there, anyone with the address can see it.',
  'W-B93': 'Mail apps cannot show pictures from {service} share links. Put the picture on your website, in Google Drive or in Dropbox, and paste its address here.',
  'W-B94': 'This is a {service} folder link. Open the picture itself in {service} and copy its link.',
  'W-B95': 'This link does not lead to a picture file in Google Drive. Open the picture itself in Google Drive and copy its link.',
  'W-B96': 'Google Drive / Dropbox / OneDrive / SharePoint / Google Photos / iCloud Drive / Box',
  // Round 6 decision 5 (spec-round6.md 2.13): a Dropbox address that is not a share link.
  'W-B97': 'This Dropbox address is not a share link, so the picture may not show in emails. Open the picture itself in Dropbox and copy its share link.',
  'W-I10': 'Paste your wa.me link, or type your number with + and the country code, for example +1 555 0101.',
  'W-I60': 'Type the number with + and the country code, for example +1 555 0101, or paste a wa.me link.',
  'W-I61': 'A Telegram username has 5 to 32 letters (a to z), digits or underscores, and it does not end with an underscore. Or paste your t.me link.',
  'W-I62': 'This link holds no phone number, so WhatsApp is shown with the social links only.',
  // Flags (spec-round2.md 1.8)
  'W-I15': 'Flag taken from +{code}: {country}. Change it here if it is not right.',
  'W-I16': '+{code} is used by more than one country. Choose yours: the list starts with them.',
  // Fonts (1.9)
  'W-I43': 'Helvetica is not installed on Windows. Mail apps that run in a browser show Arial there instead; we have not tested which font Outlook for Windows (classic) shows.',
  'W-I44': 'Segoe UI comes with Windows. On a Mac, an iPhone or an Android phone readers see Arial or a similar font instead.',
  'W-I45': "This uses each reader's own system font, so it looks different on Windows, on a Mac and on phones. Windows' own font, Segoe UI, comes first in the list.",
  // Colours
  'W-B26': 'This colour is hard to read on a white background (contrast {ratio} to 1; our check asks for at least {min}).',
  'W-B27': 'On a dark background ({dark}) this colour has a contrast of {ratio} to 1; our check asks for at least {min}.',
  'W-B27b': 'No text colour reaches {min} to 1 on both a white background and {dark}, so the starting colours are chosen for white. A mail app\'s dark mode may also change your colours, so readers may see other ones.',
  'W-B28': 'These colours pass our reading check on a white background.',
  // Icons and logos (1.4)
  'W-I32': 'These logos keep their own colours: {names}. Their brand rules do not allow the colour you chose, or we found no rule that allows it.',
  'W-I33': 'Icons in this colour are hard to see on a white background (contrast {ratio} to 1; our check asks for at least {min}).',
  'W-I34': 'Icons in this colour are hard to see on a dark background ({dark}): contrast {ratio} to 1; our check asks for at least {min}.',
  // Logo size and dark backgrounds (spec-round3.md 1.2, 1.3)
  // The singular forms W-I90s, W-I94s in the round 3 review (PAG-2); W-I96 (BRA-1), changed in round 5. Retired in
  // round 5 (spec-round5.md 1.1: no network has a smallest size, nothing raises the logo row): W-I81, W-I81s, W-I82,
  // W-I85 and W-I85s (and W-I83, W-I84, which were in the page file).
  'W-I90': "On a dark background ({dark}) these logos are hard to see: {names}. Their contrast with it is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees.",
  'W-I90s': "On a dark background ({dark}) this logo is hard to see: {names}. Its contrast with that background is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees.",
  'W-I94': '{names}: their brand rules do not allow a shape around the logo, so we do not offer a light tile behind it.',
  'W-I94s': '{names}: its brand rules do not allow a shape around the logo, so we do not offer a light tile behind it.',
  'W-I95': '{names}: we found no rule that allows a tile behind the logo, so we do not offer one.',
  'W-I96': '{name}: its rules allow its logo on a tile in a row of icons, but we do not offer a tile behind it.',
  // Social links
  'W-B33b': '{links}: about {chars} of HTML.',
  // The picture
  'W-B39': 'Your file: {before}, {w0} x {h0} pixels. The copy for your signature: {after}, {w1} x {h1} pixels, {format}.',
  'W-B40': 'Your file is already small enough: {before}. It is used as it is.',
  'W-B40b': 'Details stored inside the file, such as the camera and the place where a photo was taken, were removed.',
  'W-B41': '[Put your picture here]',
  'W-B42': 'Download the small picture',
  'W-B45': 'This picture is animated. Only its first frame is used.',
  'W-B47': 'This file is not a PNG, JPEG, GIF, WebP or BMP picture.',
  'W-B48': 'This picture is too large for this page: more than {maxImageMb} MB or more than {maxImageMegapixels} million pixels.',
  'W-B49': 'This browser could not read the picture.',
  'W-B79': 'The way to add the picture was changed to "{choice}", because the one you had chosen is not offered for {mailApp}.',
  'W-B80': 'This picture is too tall for its width to be used here. Crop it first, or choose a smaller width.',
  'W-B81': 'This picture has a see-through background and many colours. To make it much smaller, put it on a white background.',

  // SIZE: the meter
  'W-M1': '{chars} of HTML ({htmlBytes}). Pictures: {imageBytes}.',
  'W-M1b': '{chars} of HTML ({htmlBytes}). Pictures: {n} not measured.',
  'W-M2': '{chars} of HTML ({htmlBytes}). No pictures.',
  'W-M3': 'Good / Getting heavy / Heavy',
  'W-M4': 'HTML / Plain-text version / Picture / Added to each email / Icons and flags',
  'W-M5': '{chars}, {bytes}. Measured: this is exactly what the copy buttons give you.',
  'W-M6': '{bytes}. This is the size of our plain-text version. Mail apps usually send a text version of their own next to the HTML; we use this size as a stand-in.',
  'W-M7': '{w} x {h} pixels, {bytes}, {delivery}. Measured.',
  'W-M7b': '{w} x {h} pixels. The small copy this page made is {bytes}. This page cannot check which file is at your address.',
  'W-M8': "on a website / added in your mail app / inside the signature's code",
  'W-M9': 'estimate',
  'W-M10': 'About {linked} in each email, if your mail app sends the signature as built. This signature has no pictures.',
  'W-M11': 'This page cannot see which of the two your mail app does. To find out, send yourself an email and look at its size.',
  'W-M12': 'If your mail app keeps the picture as a link: about {linked} in each email. Making the picture smaller then changes loading time, not mailbox storage. If your mail app copies the picture into each email: about {embedded}. Thunderbird keeps the link unless you changed its settings. For other mail apps we have not confirmed which happens.',
  'W-M12b': 'About {linked} in each email. Thunderbird keeps a picture from a website as a link unless you changed its settings, so the picture is not inside your emails.',
  'W-M13': 'If your mail app puts the picture inside each email: about {embedded} in each email. A picture inside an email is coded into letters and digits for sending. That takes about 37% more room than the file, plus a few hundred bytes of header lines for each picture. This is for the file as this page made it.',
  'W-M13b': 'Outlook for Windows may save the picture again when it sends, which changes its size.',
  'W-M14': 'If your mail app keeps the picture on its own server and links to it: about {linked} in each email.',
  'W-M15': "About {embedded} in each email. The picture is stored in the signature's code, which is why the HTML has {chars} characters. Thunderbird sends it as an attachment in every message.",
  'W-M16': '{n} pictures are not measured, because this page does not have their files. The figures above leave them out.',
  'W-M16s': '{n} picture is not measured, because this page does not have its file. The figures above leave it out.',
  'W-M17': 'If your mail app keeps these pictures as links, shrinking them saves no mailbox storage: they are not inside your emails.',
  'W-M20': 'At {emails} on {days}, this signature adds about {total} a year to your sent email, if every email carries it and you keep them all.',
  'W-M21': 'At {emails} on {days}, if every email carries the signature and you keep them all: about {totalLinked} a year if the pictures stay links, about {totalEmbedded} if they are inside each email.',
  'W-M22': 'That is about {percent}% of a {gb} GB mailbox.',
  'W-M22b': 'That is about {percentLinked}% to {percentEmbedded}% of a {gb} GB mailbox.',
  'W-M23': 'This is arithmetic on your own numbers: the size added to each email, times the emails. It assumes every email carries the signature and that you keep your sent email. A mailbox has a storage limit and stored emails count toward it. How a mail service measures a stored email, and how many bytes it keeps on its disks, is not public, so the amount it counts can differ from this figure.',
  'W-M25': 'Each reader who keeps the email stores about the same amount in their own mailbox.',
  'W-M26': '"About" because parts are estimated: how your mail app wraps HTML and text for sending (we work it out for the usual method), and the header lines that come with each picture inside an email (we use {headerBytes} bytes, the middle value in emails we measured). The picture\'s own size inside an email is exact arithmetic. A third part cannot be estimated here: mail apps can re-write a signature when you paste it, which changes its size. We have not measured that for any mail app.',
  'W-M30': 'Our size guide. These are our own recommendations, not rules of a mail service. The picture figures come from pictures we measured. The two HTML figures are round numbers we chose; they match two limits listed below.',
  'W-M31': 'HTML: {chars}. Good up to {htmlGoodChars}, heavy above {htmlHeavyChars}.',
  'W-M32': 'Picture: {bytes}. Good up to {imageGoodKb} KB, heavy above {imageHeavyKb} KB.',
  'W-M32b': 'Picture: not measured.',
  'W-M33': 'All pictures: {bytes}. Good up to {imagesGoodKb} KB, heavy above {imagesHeavyKb} KB.',
  'W-M34': 'Added to each email with the pictures inside it: about {bytes}. Good up to {perEmailGoodKb} KB, heavy above {perEmailHeavyKb} KB.',
  'W-M35': 'Width: {px}. Above {maxWidthPx} pixels a signature may not fit a mail window or a phone.',
  // In place of W-M35 when text made to wrap is held to the width of the rest (spec-round6.md 1.2, 1.3).
  'W-M35b': 'Width: {px}, not counting text that wraps to fit the mail window, such as a disclaimer. Above {maxWidthPx} pixels a signature may not fit a mail window or a phone.',
  'W-M36': 'For linked pictures these picture sizes are about loading time, not about storage.',
  'W-M39': 'Limits of mail services',
  'W-M40': "Gmail is reported to accept signatures of up to {gmailChars} characters, counting the HTML code. This one has {chars}. We have not confirmed the figure at Google's own help pages. Gmail may re-write a pasted signature, so the number Gmail counts can differ from ours.",
  'W-M41': 'Microsoft\'s documentation for Exchange Online says a disclaimer that an administrator adds to every email with a company-wide rule (Microsoft calls it a mail flow rule) can be at most {exchangeChars} characters, including the HTML tags. This signature has {chars}. This matters only if your company\'s administrator adds the signature to every email. It is not a limit of Outlook\'s own signature box; we did not find a published limit for that. (Read on 2026-12-15 at learn.microsoft.com, "Mail flow rule actions in Exchange Online".)',
  'W-M43': 'For the year figures, type up to {maxEmails} emails a day, up to {maxDays} days a year and a mailbox size up to {maxGb} GB.', // added: a year number out of range
  // Icons, logos and flags in the meter (spec-round2.md 1.15)
  'W-I20': '{pictures} from our server, {bytes} together. Measured: these are the files\' exact sizes. Each different picture is counted once.',
  'W-I20s': '{pictures} from our server, {bytes}. Measured: this is the file\'s exact size. Each different picture is counted once.',
  'W-I51': 'If your mail app keeps the pictures as links: about {linked} in each email. If it copies them into each email: about {embedded}. Thunderbird keeps links unless you changed its settings. For other mail apps we have not confirmed which happens.',
  'W-I52': 'About {linked} in each email. Thunderbird keeps pictures from a website, such as these icons, as links unless you changed its settings.',
  'W-I54': 'Thunderbird keeps pictures from a website, such as these icons, as links unless you changed its settings.',
  'W-I55': 'A picture inside an email is coded into letters and digits for sending. That takes about 37% more room than the file, plus a few hundred bytes of header lines for each picture.',

  // Actions
  'W-A3': 'Copied: {chars}. Now paste it into your mail app.',
  'W-A4': 'Copied as plain text.',
  'W-A5': 'Copied. Your browser added a few characters of its own around the signature.',
  'W-A6': 'Your browser did not let this page copy. The HTML is selected below: press Ctrl+C (on a Mac, Cmd+C) to copy it.',
  'W-A8': 'Type your name first.',
  'W-A10': 'The file is a small web page that holds the signature: {bytes}.',
  'W-A11': 'Copied: {chars}. The picture is not in what you copied. Download it and add it in your mail app: see the steps below.',
  'W-A12': 'Thunderbird takes the code. Use "Copy the HTML" or the file download.',

  // SHRINK: input and refusals
  'W-S5': 'This is larger than {maxInputMb} MB. The usual cause is a very large picture stored in the code. Save the picture as a file and use the Build tab to make a small copy of it.',
  'W-S6': 'This file is not an HTML file.',
  'W-S7': 'Nothing was found in this. Paste a signature or its HTML code.',
  'W-S9': 'Read: {chars} ({bytes}).',
  'W-S13': 'This signature is too complex to read here: its code is nested more than {depth} levels deep or holds more than {elements} parts.',
  'W-S14': 'Something went wrong while reading this signature. Nothing was changed. Try pasting its HTML code instead.',
  // SHRINK: the report
  'W-S10': 'Your signature is {bytes}. Here is what that is made of.',
  'W-S11': 'Hidden data from Word or Outlook / Other comments in the code / Style blocks / Styles written on each part / Pictures stored in the code / Names and labels in the code that this page removes / Parts a signature cannot use (removed) / Extra spaces and line breaks / The words people read / The rest of the HTML',
  'W-S30b': 'The clean-up removed no words, no links and no pictures.',
  'W-S31': 'Background pictures were removed. Outlook for Windows (classic) does not draw them.',
  'W-S32': 'Hidden data from Word or Outlook was removed: {bytes}. This includes Outlook\'s own drawing instructions for pictures; the plain picture stays. We have not tested the result in Outlook for Windows (classic): a picture may come out at a slightly different size there. Check it before you use it.',
  'W-S33': 'Parts a signature must not contain were removed: {list}.',
  'W-S34': '{rules} could not be kept.',
  'W-S36': 'These words were inside parts that had to be removed: {text}.',
  'W-S37': 'The link on "{text}" was removed because its address starts with {scheme}.',
  'W-S37b': 'The link on "{text}" was removed because its address could not be read.',
  'W-S38': 'A picture had {n} clickable areas. They were removed, so those links are gone.',
  'W-S38s': 'A picture had {n} clickable area. It was removed, so that link is gone.',
  // SHRINK: pictures
  'W-S20': 'Stored in the code: {bytes}, {w} x {h} pixels. It travels inside every email, and it counts in the HTML\'s characters.',
  'W-S22': 'This picture travels inside each email as a separate file. This page does not have the file. Choose it to measure it and get a smaller copy.',
  'W-S22b': 'This picture is a separate file next to the signature. As far as we could tell from the Outlook emails we measured, Outlook sends such a file inside each email. This page does not have the file. Choose it to measure it and get a smaller copy.',
  'W-S23': 'Linked from {host}. If your mail app keeps the link, the picture is not inside your emails. Some mail apps copy a linked picture into each email when you paste the signature. This version does not download linked pictures, so it is not measured. If you have the file, choose it to measure it.',
  'W-S24': 'A picture pointed at a file on a computer ({name}). A mail app cannot use that address, and it can show a user name, so it was taken out. The words "[Put your picture here]" mark its place. Choose the file to get a small copy, then add it in your mail app at that place.',
  'W-S25': 'A picture had an address this page does not accept (for example an SVG picture stored in the code). It was taken out. Its description, if it had one, was left as text.',
  'W-S26': 'Choose the file',
  'W-S27': 'Your file: {before}. Smaller copy: {after}. Download it and put it where the old file was, as {name}.',
  'W-I53': "{pictures} from Link To Card's server ({host}): {bytes} together. Each different picture is counted once. If your mail app keeps the links, they are not inside your emails.",
  'W-I53s': "{pictures} from Link To Card's server ({host}): {bytes}. Each different picture is counted once. If your mail app keeps the link, it is not inside your emails.",
  'W-S66': 'This picture is animated. It was left as it is: this version does not shorten animations.',
  'W-S67': 'This picture is a {type} file that goes back under its old name, so it cannot be saved as another type here. It was left as it is.',
  'W-S69': 'The size this picture is shown at could not be read from the code, so it was saved again at its own size.',
  // SHRINK: the steps
  'W-S50': '{step}: not applied. It would change the look ({reason}).',
  'W-S50b': '{step}: not applied. This browser could not draw the two versions to compare them.',
  'W-S51': '{step}: not applied. It would not make the signature smaller.',
  'W-S52': '{step}: nothing to do in this signature.',
  'W-S58': '{step}: {saved} less.',
  'W-S59': 'some text would change near "{snippet}" / a text style would change / some text would move by up to {px} / {parts} would move by up to {px} / a picture would move or change size / the number of pictures would change / a border or a background would change / the size of the signature would change',
  'W-S70': 'Word editing settings', // added: short name of the step editor-css
  'W-S71': 'Styling added by copying', // added: copy-residue
  'W-S72': 'Colours in six digits', // added: colours
  'W-S73': 'Extra spaces', // added: whitespace
  'W-S74': 'Empty wrappers', // added: spans
  'W-S75': 'Unused class names', // added: classes
  'W-S76': 'Smaller pictures', // added: images
  'W-S77': 'The step "{steps}" below removes this.', // added: the fix line of a finding
  'W-S77b': 'The steps below remove this: {steps}.', // added: the fix line of a finding that several steps remove
  'W-S80': "The style block stays: its rules still give parts of the signature their look, such as Word's paragraph spacing and link colour. This version cannot write them onto each part. Word's spacing and tab settings stay too: Outlook for Windows (classic) draws the signature with them.",
  // SHRINK: the result
  'W-S60': 'This signature uses picture files that sit next to it. Download it as a file and keep it with those pictures. Copying it would leave the pictures behind.',
  'W-S61': 'What you gave: {before}. The result: {after}. That is {saved} less ({percent}%).',
  'W-S62': 'Added to each email, before: about {before}. After: about {after}. Both assume your mail app sends the signature as it is.',
  'W-S62b': 'Added to each email after cleaning: about {after}. We give no before figure. {hidden} hidden data from Word or Outlook, and in the Outlook emails we measured Outlook did not send that data with each email. Removing it makes the file smaller and helps where characters are limited. It may not make your emails smaller.',
  'W-S64': 'Pictures inside each email: about {before} before, about {after} after.',

  // Findings (one per rule of signature-lint.js RULES; L5 as a warning is W-L5b, T1 is W-LT1)
  'W-L0': 'Nothing to report.',
  'W-L4': "{n} pictures are stored in the code. Gmail does not show such pictures, and their text counts in full in the HTML's characters.",
  'W-L4s': "{n} picture is stored in the code. Gmail does not show such pictures, and its text counts in full in the HTML's characters.",
  'W-L5': '{n} pictures had an address a mail app cannot use and were taken out.',
  'W-L5s': '{n} picture had an address a mail app cannot use and was taken out.',
  'W-L5b': '{n} pictures use an address that starts with http://. Web mail pages that are served securely may not show them. Use https://.',
  'W-L5c': '{n} picture uses an address that starts with http://. Web mail pages that are served securely may not show it. Use https://.',
  'W-L6': "{n} pictures are SVG, WebP, AVIF, HEIC, TIFF or ICO files. Not every mail app shows these. PNG and JPEG are the safe choices; Microsoft's documentation says SVG is not supported in mail signatures.",
  'W-L6s': "{n} picture is an SVG, WebP, AVIF, HEIC, TIFF or ICO file. Not every mail app shows these. PNG and JPEG are the safe choices; Microsoft's documentation says SVG is not supported in mail signatures.",
  'W-L7': "{n} styles write a colour in a newer form. According to the caniemail project's test notes, Gmail then drops the whole style of that part.",
  'W-L7s': "{n} style writes a colour in a newer form. According to the caniemail project's test notes, Gmail then drops the whole style of that part.",
  'W-L9': 'The signature contained {list}. Gmail and Outlook for Windows (classic) remove or ignore these.',
  'W-L10': "{n} parts get their look only from a style block. According to the caniemail project's test data, Gmail does not read style blocks inside a message; there that look is lost. This version cannot move the rules onto the parts.",
  'W-L10s': "{n} part gets its look only from a style block. According to the caniemail project's test data, Gmail does not read style blocks inside a message; there that look is lost. This version cannot move the rules onto the parts.",
  'W-L11': '{n} pictures have no fixed width and height. Outlook for Windows (classic) can then show them at the wrong size.',
  'W-L11s': '{n} picture has no fixed width and height. Outlook for Windows (classic) can then show it at the wrong size.',
  'W-L13': '{n} pictures have no text for when they do not show.',
  'W-L13s': '{n} picture has no text for when it does not show.',
  'W-L16': '{n} pictures hold more than twice the pixels they are shown at, or fewer than they are shown at.',
  'W-L16s': '{n} picture holds more than twice the pixels it is shown at, or fewer than it is shown at.',
  'W-L17': '{n} pictures are heavier than our size guide.',
  'W-L17s': '{n} picture is heavier than our size guide.',
  'W-L18': '{n} styles use layout methods that Outlook for Windows (classic) does not support. Tables are the safe way.',
  'W-L18s': '{n} style uses a layout method that Outlook for Windows (classic) does not support. Tables are the safe way.',
  'W-L29': 'A browser added its own styling when this was copied: about {chars} that normally have no effect.',
  'W-L30': 'Settings and hidden data from Word or Outlook were found: about {chars}.',
  'W-L32': 'Extra spaces, empty wrappers and long colour forms: about {chars} that can go.',
  'W-L36': '{n} pictures are animated. In our test a 24-frame animation was 167 KB, and its first frame alone was under 6 KB. Some versions of Outlook for Windows show only the first frame.',
  'W-L36s': '{n} picture is animated. In our test a 24-frame animation was 167 KB, and its first frame alone was under 6 KB. Some versions of Outlook for Windows show only the first frame.',
  'W-LT1': '{n} tracking pictures were found (from {hosts}). A tracking picture tells its sender when an email is opened. This version leaves them in.',
  'W-LT1s': '{n} tracking picture was found (from {hosts}). A tracking picture tells its sender when an email is opened. This version leaves it in.',

  // Count fragments (spec-round2.md 1.11): the one form for 1, the other for every other number; counted() picks.
  'W-N1': '{n} character',
  'W-N2': '{n} characters',
  'W-N3': '{n} link',
  'W-N4': '{n} links',
  'W-N5': '{n} email a day',
  'W-N6': '{n} emails a day',
  'W-N7': '{n} day',
  'W-N8': '{n} days',
  'W-N9': '{n} style rule',
  'W-N10': '{n} style rules',
  'W-N11': '{n} pixel',
  'W-N12': '{n} pixels',
  'W-N13': '{n} part',
  'W-N14': '{n} parts',
  'W-N15': '{n} picture',
  'W-N16': '{n} pictures',
  // The hidden-data part of W-S62b: "is" for 1 byte and for a size in KB or MB, "are" for 0 and 2 to 1,023 bytes.
  'W-N17': '{bytes} of this file is',
  'W-N18': '{bytes} of this file are',
});

/**
 * The wording ids the page script picks by a code of another module rather than by name: a finding's rule, a step of
 * SHRINK, a refusal of the pipeline, a reason a step was not applied, a picture's note. Every id here has its entry in
 * MESSAGES.
 */
export const CODE_IDS = Object.freeze({
  rule: Object.freeze({
    L4: 'W-L4', L5: 'W-L5', 'L5-warn': 'W-L5b', L6: 'W-L6', L7: 'W-L7', L9: 'W-L9', L10: 'W-L10', L11: 'W-L11', L13: 'W-L13',
    L16: 'W-L16', L17: 'W-L17', L18: 'W-L18', L29: 'W-L29', L30: 'W-L30', L32: 'W-L32', L36: 'W-L36', T1: 'W-LT1',
  }),
  // The singular sentence of each finding that counts, for a count of 1 (spec-round2.md 1.11).
  ruleOne: Object.freeze({
    L4: 'W-L4s', L5: 'W-L5s', 'L5-warn': 'W-L5c', L6: 'W-L6s', L7: 'W-L7s', L10: 'W-L10s', L11: 'W-L11s', L13: 'W-L13s',
    L16: 'W-L16s', L17: 'W-L17s', L18: 'W-L18s', L36: 'W-L36s', T1: 'W-LT1s',
  }),
  // The two forms of the hidden-data part of W-S62b (bytesPart).
  bytes: Object.freeze({ one: 'W-N17', other: 'W-N18' }),
  step: Object.freeze({
    'editor-css': 'W-S70', 'copy-residue': 'W-S71', colours: 'W-S72', whitespace: 'W-S73', spans: 'W-S74', classes: 'W-S75', images: 'W-S76',
  }),
  refusal: Object.freeze({ 'too-large': 'W-S5', 'too-complex': 'W-S13', empty: 'W-S7', failed: 'W-S14', 'not-text': 'W-S6' }),
  reason: Object.freeze({ look: 'W-S50', 'look-unavailable': 'W-S50b', 'no-saving': 'W-S51', 'not-applicable': 'W-S52' }),
  pictureNote: Object.freeze({ 'animated-kept': 'W-S66', 'type-kept': 'W-S67', 'own-size': 'W-S69', 'metadata-removed': 'W-B40b', 'alpha-photo': 'W-B81', 'first-frame-only': 'W-B45' }),
  imageError: Object.freeze({
    'not-image': 'W-B47', 'too-large': 'W-B48', 'too-many-pixels': 'W-B48', 'output-too-large': 'W-B80', 'decode-failed': 'W-B49', 'encode-failed': 'W-B49',
  }),
});

const has = (object, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key);

/** {name} filled from `values` (a missing value leaves the placeholder as it is). */
function fill(text, values) {
  if (!values) return text;
  return text.replace(/\{([A-Za-z0-9]+)\}/g, (whole, key) => (has(values, key) && values[key] != null ? String(values[key]) : whole));
}

/** The sentence of a wording id with its placeholders filled; an id that is not in MESSAGES throws. */
export function message(id, values) {
  if (!has(MESSAGES, id)) throw new Error(`signature-messages: no sentence "${id}"`);
  return fill(MESSAGES[id], values);
}

/** One item of an entry that holds a list separated by " / " (W-M3, W-M4, W-M8, W-S11, W-S59, W-B96). */
export function part(id, index, values) {
  const items = message(id).split(' / ');
  if (!(index >= 0 && index < items.length)) throw new Error(`signature-messages: "${id}" has no item ${index}`);
  return fill(items[index], values);
}

let pluralRules = null;

/**
 * The plural category of a count in English: 'one' for 1, 'other' for every other number (0, 2, 1.5 ...). One place
 * decides it, through the browser's own rules (Intl.PluralRules, in Safari since 13).
 */
export function pluralForm(n) {
  if (pluralRules === null) pluralRules = new Intl.PluralRules('en-US');
  const number = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return pluralRules.select(number);
}

/**
 * The sentence of `oneId` for a count of 1 and of `otherId` for any other count, filled with `values` and with {n}: the
 * count with thousands separators ("1,234").
 */
export function counted(n, oneId, otherId, values) {
  const number = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return message(pluralForm(number) === 'one' ? oneId : otherId, { ...(values || {}), n: number.toLocaleString('en-US') });
}

/**
 * "{bytes} of this file is" or "... are" (W-N17, W-N18) for a size in bytes: "is" for 1 byte and for a size written in
 * KB or MB ("1.2 KB of this file is"), "are" for 0 bytes and for 2 to 1,023 bytes ("395 bytes of this file are").
 */
export function bytesPart(bytes) {
  const whole = typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes) : 0;
  return message(whole === 1 || whole >= 1024 ? CODE_IDS.bytes.one : CODE_IDS.bytes.other, { bytes: formatBytes(whole) });
}
