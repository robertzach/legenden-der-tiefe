"""Erzeugt die zwei Platzhalter-Musikstücke selbst (gezupfte Saiten, Flächen, Trommeln).
Aufruf auf dem Mac: python3 scripts/platzhalter-musik.py"""
import array, math, os, random, subprocess, tempfile, wave

SR = 22050
ZIEL = os.path.join(os.path.dirname(__file__), "..", "public", "audio")
hz = lambda m: 440 * 2 ** ((m - 69) / 12)


class Spur:
    def __init__(self, sekunden):
        self.n = int(sekunden * SR)
        self.l, self.r = [0.0] * self.n, [0.0] * self.n

    def dazu(self, start, ton, laut=1.0, pan=0.0):
        i0 = int(start * SR)
        l, r = laut * (1 - pan) / 2, laut * (1 + pan) / 2
        for i, x in enumerate(ton):  # Ausklang läuft in den Anfang: nahtlose Schleife
            j = (i0 + i) % self.n
            self.l[j] += x * l
            self.r[j] += x * r

    def hall(self):
        for s in (self.l, self.r):
            for d, g in ((0.113, 0.28), (0.197, 0.2), (0.307, 0.13)):
                d = int(d * SR)
                alt = s[:]
                for i in range(self.n):
                    s[i] += alt[i - d] * g

    def schreiben(self, name):
        self.hall()
        spitze = max(max(map(abs, self.l)), max(map(abs, self.r)))
        daten = array.array("h")
        for a, b in zip(self.l, self.r):
            daten.append(int(a / spitze * 26000))
            daten.append(int(b / spitze * 26000))
        wav = os.path.join(tempfile.mkdtemp(), "t.wav")
        with wave.open(wav, "wb") as w:
            w.setnchannels(2), w.setsampwidth(2), w.setframerate(SR)
            w.writeframes(daten.tobytes())
        ziel = os.path.join(ZIEL, name)
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", wav, ziel], check=True)


def saite(m, dauer, hell=0.5):
    n = int(SR / hz(m))
    p = [random.uniform(-1, 1) for _ in range(n)]
    for _ in range(3):
        p = [(p[i] + p[i - 1]) / 2 for i in range(n)]
    aus = []
    for i in range(int(dauer * SR)):
        j = i % n
        x = p[j]
        aus.append(x * min(1, (dauer * SR - i) / 2000))
        p[j] = 0.9975 * (hell * x + (1 - hell) * p[(j + 1) % n])
    return aus


def flaeche(m, dauer, obertoene=4, an=1.2):
    n, f = int(dauer * SR), hz(m)
    return [
        min(1, i / SR / an, (n - i) / SR / an)
        * sum(math.sin(2 * math.pi * f * k * i / SR * (1 + 0.001 * k)) / k**1.7 for k in range(1, obertoene + 1))
        for i in range(n)
    ]


def trommel(f=62, dauer=0.5):
    return [math.sin(2 * math.pi * (f * i / SR + 1.6 * (1 - math.exp(-i / SR * 28)))) * math.exp(-i / SR * 8) for i in range(int(dauer * SR))]


def rassel():
    return [random.uniform(-1, 1) * math.exp(-i / SR * 45) for i in range(int(0.12 * SR))]


def ruhig():
    schlag = 60 / 72
    akkorde = [(50, 57, 62, 66, 69), (47, 54, 59, 62, 66), (43, 55, 59, 62, 67), (45, 52, 57, 61, 64)] * 4
    s = Spur(len(akkorde) * 4 * schlag)
    melodie = [74, None, 73, 69, 71, None, 69, 66, 67, 69, 71, None, 69, None, 64, None]
    for t, a in enumerate(akkorde):
        for k, i in enumerate((0, 2, 3, 4, 1, 3, 4, 2)):
            s.dazu((t * 4 + k / 2) * schlag + random.uniform(0, 0.015), saite(a[i], 2.2), 0.8 if k else 1.1, 0.3 * math.sin(k))
        for m in a[1:4]:
            s.dazu(t * 4 * schlag, flaeche(m, 4.6 * schlag), 0.05, -0.2)
        if 4 <= t < 12:
            for k in range(4):
                m = melodie[(t % 4) * 4 + k]
                if m:
                    s.dazu((t * 4 + k) * schlag, saite(m, 2.5, 0.6), 0.9, 0.35)
    s.schreiben("musik-ruhig-platzhalter.m4a")


def kampf():
    schlag = 60 / 138
    akkorde = [(38, 50, 57, 62, 65), (38, 50, 57, 62, 65), (34, 46, 58, 62, 65), (36, 48, 55, 60, 64)] * 4
    s = Spur(len(akkorde) * 4 * schlag)
    for t, a in enumerate(akkorde):
        for k in range(8):
            z = (t * 4 + k / 2) * schlag
            s.dazu(z, saite(a[1] + (12 if k in (3, 6) else 0), 0.28, 0.7), 1.3, -0.2)
            s.dazu(z, rassel(), 0.16 if k % 2 else 0.07, 0.4)
            if k in (0, 3, 6):
                s.dazu(z, trommel(), 1.5)
            if t % 4 == 3 and k > 3:
                s.dazu(z, trommel(95, 0.3), 0.9, 0.3)
        for m in a[:1] + a[2:]:
            s.dazu(t * 4 * schlag, flaeche(m, 4.1 * schlag, 7, 0.12), 0.1)
        if t >= 8:
            for k, i in enumerate((4, 3, 4, 2)):
                s.dazu((t * 4 + k) * schlag, flaeche(a[i] + 12, schlag * 1.1, 5, 0.05), 0.14, 0.2)
    s.schreiben("musik-kampf-platzhalter.m4a")


random.seed(7)
ruhig()
kampf()
