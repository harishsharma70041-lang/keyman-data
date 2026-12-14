const puppeteer = require('puppeteer');
const fs = require('fs');
const axios = require('axios');

const KEYMAN_USER = process.env.KEYMAN_USER;
const KEYMAN_PASS = process.env.KEYMAN_PASS;
const API2CAPTCHA = process.env.CAPTCHA_API_KEY;
const COOKIES_FILE = './cookies.json';

(async () => {
    const browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1920,1080'],
        defaultViewport: null,
    });

    const page = await browser.newPage();
    await page.setDefaultTimeout(30000);
    await page.setViewport({ width: 1920, height: 1080 });

    try {
        await page.goto('https://keyman.xkk.io', { waitUntil: 'networkidle2' });

        const captcha = await page.$('div.g-recaptcha, iframe[title="reCAPTCHA"]');
        if (captcha) {
            console.log("🔥 CAPTCHA DETECTED — Solving...");
            await solveRecaptcha(page);
        }

        await page.type('input[name="username"]', KEYMAN_USER, { delay: 100 });
        await page.type('input[name="password"]', KEYMAN_PASS, { delay: 100 });
        await page.click('button[type="submit"]');

        try {
            await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 });
        } catch (e) {
            await solveRecaptcha(page);
            await page.click('button[type="submit"]');
            await page.waitForNavigation({ waitUntil: 'networkidle2' });
        }

        const cookies = await page.cookies();
        fs.writeFileSync(COOKIES_FILE, JSON.stringify(cookies, null, 2));
        console.log("✅ Login successful — cookies saved!");

        const jsonRes = await fetchJSON(cookies);
        fs.writeFileSync('./data.json', JSON.stringify(jsonRes, null, 2));
        fs.writeFileSync(path.join(__dirname, 'data.json'), JSON.stringify(jsonRes, null, 2));
        console.log(process.cwd());
        fs.writeFileSync(COOKIES_FILE, JSON.stringify(cookies, null, 2));
        console.log("✅ Login successful — cookies saved!");


        await browser.close();
    } catch (err) {
        console.error("🚨 Error:", err.message);
        await browser.close();
    }
})();

async function solveRecaptcha(page) {
    const siteKey = await page.$eval('div.g-recaptcha', el => el.getAttribute('data-sitekey'));
    const pageUrl = page.url();

    const res = await axios.get('http://2captcha.com/in.php', {
        params: {
            key: API2CAPTCHA,
            method: 'userrecaptcha',
            googlekey: siteKey,
            pageurl: pageUrl,
            json: 1,
        },
    });

    const reqId = res.data.request;

    await new Promise(r => setTimeout(r, 5000));

    for (let i = 0; i < 20; i++) {
        const res = await axios.get('http://2captcha.com/res.php', {
            params: {
                key: API2CAPTCHA,
                action: 'get',
                id: reqId,
                json: 1,
            },
        });

        if (res.data.status === 1) {
            const token = res.data.request;
            await page.evaluate((token) => {
                document.getElementById('g-recaptcha-response').value = token;
                const evt = document.createEvent('Event');
                evt.initEvent('input', true, true);
                document.getElementById('g-recaptcha-response').dispatchEvent(evt);
            }, token);
            return;
        }

        await new Promise(r => setTimeout(r, 5000));
    }

    throw new Error("CAPTCHA solve timeout");
}

async function fetchJSON(cookies) {
    const res = await axios.get('https://keyman.xkk.io/newapi/channel/page', {
        headers: {
            'Cookie': cookies.map(c => `${c.name}=${c.value}`).join('; '),
            'Accept': 'application/json',
        },
    });
    return res.data;
}
