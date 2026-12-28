# Your network and the passcode

This page covers who can reach the studio and how: the family passcode, the secure port phones use, the names it answers to, and what not to put in front of it.

**Keep it at home.** The studio is made for the family's own Wi-Fi. Don't expose it to the internet.

## The family passcode

Other devices on the Wi-Fi give the passcode once, and a cookie remembers it.

- It's six digits, made up on the first run. `--passcode <yours>` picks your own.
- It's printed when the server starts, and shown under the QR code that opens a song or an album on a phone.
- QR codes carry it, so a scanned phone just opens. So does the address under the code: share either only with people you'd give the passcode.
- Wrong guesses are held to eight a minute from each device.

Anyone with the passcode can make, change and delete songs, so keep it in the family.

**The computer running the studio never needs it.** So don't put the studio behind a reverse proxy or a tunnel on the same machine (Caddy, nginx, `tailscale serve`): everything would arrive from the computer itself and walk straight in.

## The secure port

Phones only lend their microphone to a secure page. So the studio also runs one, on port 8037, with a certificate it makes for itself with `openssl`. No one vouches for that certificate, so the first visit shows a privacy warning to tap past.

`--securePort` changes the port, and `--securePort=0` turns it off. Phones then open the plain address, without their microphones.

## One address for each device

Phones and tablets are sent to one address, whichever link or name they used: the secure port, on the computer's home-network address.

What a browser remembers for a site is kept per address: arcade mode, and the field recorder's waiting sounds. One address keeps it in one place. If the router gives the computer a new address, those devices start fresh.

## The names it answers to

The studio only answers to its own names:

- `localhost`,
- the computer's hostname, with or without `.local`,
- its home-network addresses.

To reach it by another, say a `studio.home` your router hands out, start it with `--allowHost studio.home`. This stops a web page from pointing a name of its own at the studio.

It listens on IPv4 only.
