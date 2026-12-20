# Demo video script (≤ 3 minutes)

The rules require the video to show AWS being used. Record against the deployed site (the `SiteUrl` output of the CloudFormation stack), not localhost.

## Before recording

- [ ] Check that the app header says "Google Gemini". If it says "AI off", set `AiProvider` and `GeminiApiKey` on the stack first (see [GEMINI.md](GEMINI.md)).
- [ ] Confirm the SES sender email.
- [ ] Verify two inboxes in SES: one "guest", one "crew".
- [ ] Sign up an organizer account through the site. The confirmation code arrives by email.
- [ ] Open these windows: the organizer studio, a phone-sized guest window, the guest inbox, and the AWS console with tabs for CloudFormation outputs, DynamoDB items, Lambda/CloudWatch logs and the SES sending stats.
- [ ] Put 3–4 real festival photos and one short clip (under 90 s) in a folder, ready to drag in.
- [ ] Do one practice run so the Lambdas are warm. Delete that event afterwards. The live site allows 40 AI requests a day in total, so don't rehearse too many times on it.
- [ ] Never show the AI Lambda's environment variables on screen: the Gemini key is visible there.

## Script

| Time | Screen | Say |
|---|---|---|
| 0:00–0:12 | Landing page | "Event details live in five places. When plans change, guests and crew act on whichever copy they saw last. Huddle gives every event one link that is always current." |
| 0:12–0:22 | Sign up → organization setup → organization home | "Sign up and you set up your organization: a name, an address, colours. Every club gets its own events portal, the way companies get a careers site on Workday. Teammates join with a link." |
| 0:22–0:40 | Dashboard → type the winter festival prompt | "I describe the event the way I'd text a friend. A Python Lambda on AWS calls Google Gemini and drafts a structured page: schedule, venues, entrances, accessibility." Show the "Still missing" questions. |
| 0:40–1:00 | **Design & photos** tab: drop three festival photos and a clip → **Design my page** → click through the Night and Poster themes | "Now I drop in a few photos, like setting up a dating profile. They go straight to S3 and Amazon Rekognition screens each one. Gemini looks at them and designs the page: theme, colours, cover and a gallery with little prompt cards. I can change any of it." |
| 1:00–1:10 | Publish → Copy guest link → E-invitation tab | "Publish, and that's the link guests keep. It also becomes an invitation card with a QR code, emailed through Amazon SES." |
| 1:10–1:25 | Phone window: open the link (the themed page) and register with **Step-free access** | "Guests register on the same page and can tell us what access support they need." |
| 1:25–2:00 | Chat: *"It's too cold. Move the acapella performance indoors to Student Center Hall B, same time."* → Review & publish | "Twenty minutes before the show it's too cold, so I just say so. Huddle computes exactly what changed. That part is code, not AI. The model drafts the guest notice, an accessibility note, and an instruction for each crew role. I review it, then publish and notify." |
| 2:00–2:20 | Phone: the same link (banner, highlight, **Listen**) → guest inbox email → **Got it** | "Same link, new venue, highlighted, and Amazon Polly reads the update aloud. Asha asked for step-free access, so her email includes the ramp and lift at the East entrance." |
| 2:20–2:30 | Portal → **Ask** "Is there step-free access at the new venue?" | "Guests can also just ask. The answer comes only from the published page, so it already knows about the move." |
| 2:30–2:42 | Updates & acks tab | "And I can see who has actually got the message: guests and each crew member, by role and post." |
| 2:42–3:00 | AWS console: CloudFormation resources list | "It's all serverless on AWS: S3, Cognito, API Gateway, Lambda in Node and Python, DynamoDB, Rekognition, EventBridge, SES, Polly, SQS and Budgets, deployed with SAM. Bedrock and CloudFront are in the template too, ready for when AWS clears our new account. Idle cost is close to zero." |

## The prompt to paste

> We're running Frostlight Festival 2026 on Wed 23 Dec, 4 to 10 PM, for the Student Activities Council. Opening lights at 4 on the Open-Air Stage on Central Lawn, hot chocolate stalls on Cocoa Lane from 4:30 to 9:30, Harmonix acapella night 7 to 8 on the open-air stage, and a closing lantern walk at 9:15. Backup indoor venue is Student Center Hall B, ground floor, use the East entrance (ramp, lift, quiet room G04). Capacity 400.
