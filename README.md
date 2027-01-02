# Human Renaissance

Human Renaissance is a marketplace-web-app for freelancers and commissioners. Its aim is to rethink communication between artists and partners and shape it new through new interaction concepts!

## Feature list

- A commission marketplace with applications, multi-artist commissions, and art-group collaborations.
- Commission workspaces with tasks, chat, unread-message tracking, price offers, and audio/video calls.
- Art groups with membership management, shared artboards, and recurring retainer commissions.
- Territorial art: groups draw on a shared map, grow their territory through completed commissions, and compete in art wars.
- Art war: Battles between art groups on who completes more commissions in a 5 day time window.

## Additional Info

There is another Readme called README_AI.md. It´s for the distinction between my ReadMe entries and the ones of the Agent. If something here is written by an agent (which will be very little), it is because it says a very similiar thing I want to say. Although I should say, that I didn´t take any care of it. This, what you are currently reading, is the heart of this developement.

## Concept

The core idea of this app is to reshape the communciation of commissioners and artists when talking business. I wanted to achieve this idea through new interaction concepts, such as the community features where you can battle other communities and so on.
I still tried to keep the UX very lean, so people have a clearer cognitive model of the app and know exactly what it is for. I just like elegant designs more because they fullfill their purpose much more easier.
The initial idea was to brand it as a no-ai--go-human-art policy but after a presentation at my uni I never really brought it up again, but I gotta say it would be a good marketing strategy.
So because of that the UI is trying to create a pen-and-paper feeling with it´s white background with grid background, black typo and orange marker highlighting. For divider borders I often used a box-shadow inset so it looks like a cut-out piece in a book. In a way the UI is also trying to be human-made.

## Tech Stack

Frontend: Next.js with App Router (Port 5173), React Server Components and Tailwind CSS
Backend: Express (Port 3000(process.env.PORT))

Security: bcrypt for password hash, Session-JWT with HttpOnly cookies. Resource queries are scoped to the authenticated `req.user.userId`, and the frontend uses `authFetch` for credentialed requests.

Testing: Vitest for unit tests ('npx vitest run')

Database: MySQL via Prisma ORM

Ressources: Artist, Commissioner, Commission, Artgroups, Artboard, Chats, Calls
Hierarchy: 1 Commission belongs to 1 commissioner
            n Artists apply to one commission
            n Artists can be accepted in one commission
            n Artists can be part of one artgroup
            1 Artgroup can have 1 Artboard
            Each commission has one chat; fusion commissions share a group chat,
            separate from chats for other commissions

Modules: Artgroup, Auth, Commission, MyProfile and Retainer

Data Scheme:

The full data schema can be found in [server/schema.prisma] - I didn´t wanted to copy the whole thing here.

# Change log

## Initial Commit 24_10_2026

initially set up the full-stack setup with vite+react and express. A nice working website came out, but there is still much work todo.

## Migrated Next.js 24_10_2026

Migrated from Vite+React to Next.js because of SEO and up-to-date Data. Either way I want to strengthen my know-how with that framework since it´s industry standard. 

## Implemented first UI changes 26_10_2026

A fully fletched out UI is about to be implemented, for now the first screen, where you make a comission via prompt, is created.

Second screen, with an overview of the commissions.

## Starting REST-API implementation 26_10_2026

Implemented an API-endpoint for commission, I tested it via the Hoppscotch Desktop App

Already implemented API Endpoints are:
    - Commissions
    - Commissioners
    - Artists
    - Registrations
    - Art groups
    - Chats

Now that the API is set, I can continue working on implementing new screens that correspond to the API Design

## Further implementation of Screens 26_10_2026

added a User Profile Screen for commissioners

## Set up a SQLite databank and installed Prisma as ORM 31_10_2026

Replaced API Handlers:
- Artgroups
- Artists
- Commissioner
- Commissions
- Chat

Data persistancy is now secured with SQLite and Prisma ORM. This is of course not the final solution. For the deployment I will probably migrate PostGreSQL and need a secondary data bank for the Portfolio Pictures, for that I will use a S3 - data bank. Next up is authentification :thumpsup:

## Working on AuthN & AuthZ 07_11_2026

Added Post Handlers for /auth/register & /login, password hashes (bcrypt), JWT payloads for authZ and the agent implemented cors for this. I expect a few bugs.

First worked on an DIY implementetion of authN & authZ but for exploring purposes I switched up to Clerk authentification. If there is time, I will maybe switch back to a DIY solution.

09_11_2026: I am reverting back to a DIY solution, because clerk made many problems and didn´t gave me the agency for the UX I am aiming for. Still good to know that there is an easy-to-implement & fast-to-market approach to auth.
Implemented a middleware and replaced fetch() with authFetch()
For security issues: Added a owner concept to art groups. Fixed chat reassignment vulnerability. Implemented a centralized JWT config with stronger rules to it and it now checks JWT at server startup too.

## Further API Work 10_11_2026

I linked the login and registration now to artist and commissioner account. So when registering now you choose if you are an artist or a commissioner. Before you were always a commissioner.

## Further Work on implementation of more screens and overhaul of old ones 10_11_2026

So I got my designs in Figma ready to be implemented and here is the list of screens that are implemented:
    - Login screen overhauled
    - Register screen no.
        - 1
        - 2
        - 3
        - 4 (With that I overhauled the Auth API, where it now stores auth data but creates profile data with a transaction)

## Bug fixed old screens and API systems and overhauled API for architectural decision 13_11_2026

So I know to make the difference between storing ground data in a future PostGre and storing picture meta data in a S3 Object store, for that I overhauled the Artist API as well as it´s Prisma data, so it is more S3-suitable.
Also I am implementing new screens like the market and profile screens for artists.

## Added an chat overview screen as first step of implementing chat functions 03_12_2026

I also changed the architectural rules so people can only chat with one another, if they have an open commission with one another.

Now I also added the chat screen itself with socket.io, so I use websockets for communication. Altough it still has the bug of not polling messages, when I am not in the chat screen.

And as the final part I added video and speech calls with features like screen sharing. For this I used native WebRTC

## Added a screen to join art groups 03_12_2026
and create Art groups

## Added Artboards 03_12_2026
So art groups are the communites of the app, and for the members of the community to communicate with one another, I implemented the artboard. Every art group has one art board and on it can the rules, goals or news be written. It´s completely up to the art group to custimize it. With this came other architectural decisions like it having no poling or synchronization whatsoever, if people want the newest version, they need to refresh the page.

## Added Artscape 04_12_2026

Artscape is a feature, where people can, based on where they live, draw on a synchronized world map. It looks up where you live and dedicates a 15 kilometer radius to you, on where you can finally draw, you can also explore other areas to find what other people have drawn there.
It works with OpenStreetMap Services and Leaflet library and it stores strokes in a new table in the databank and broadcast it with a socket.io event.

## Bug fixes 04_12_2026

Now that the implementation of the core features is done, I am now up to fixxing bugs and making sure the functionality works.

## Stresstesting and updating features 08_12_2026

So in the last couple of days I was mostly stress-testing the features and searching for bugs. As I fixed most of the bugs I sentenced a major UX issue. The chats were distinct from the commissions, so the chats were just assigned to the people, creating confusions, if two people take part in many fusion-commissions. I needed a way of making clear distinctions between the chats. So I made the architectural re-structuring of refactoring the chats inside a new viewRunningCommission.jsx. This new page should also function as a dashboard for the commissions, storing picture data in a list, as well as a synchronized To-Do-List. This is a big but necessary change to the app, because it makes the existing chat-function useless. When connecting with people, users should only concentrate on the commissions and art groups.

The new task-feature are reinforced by a /commission/:id/task endpoint with a data model entry in prisma. The chats backend remains the same with the socket.io-connection. Another socket.io-connection is also opened for incoming calls, an active call also opens up a seperate socket.io connection. The rest (commission details, chat images, tasks) react to 15-second-polling.

Added a role-based "Close Commission" button 08_12_2026

There was also a feature not functioning right. Fusion commissions, immediatly started after accepting the second applicant, which is not right, the commissioner should be able to accept as many as he likes (max cap at 8 right now to prevent abusing), and just be given the option to start the commission with the already accepted artists whenever he likes.

Stresstesting and bug-fixxing continues 10_12_2026

Added a button to full-screen the artboard, although it gets a bit of problems with the resolution. Because it scales a single PNG, maybe I will change the resolution of it. 10_12_2026

Added a logic for unread messages. Users now see in the commission overview screen, that there are new messages for him to read. For this I expanded the data model with an entry for unread messages, that track what the last message was.

## New Features incoming! - Art-war - 10_12_2026

So right now I am planning on a art-war feature. Which lets art group declare a war against other art groups. There will be no accept/decline-logic, if war is declared then war is declared. After the declaration a timer for 5 days start, in these 5 days the artists of each group need to complete as much commissions as possible. The winner will get something, that is not implemented in yet (territorial space on the world map to draw on.)

For now I just expanded the data model to keep account of when commissions credited to artists are done.

Art wars are now implemented! Declaring a war works with a new API endpoint POST /api/artgroup/war, which also creates an ending 5 days later, and puts each contender to a new data table, the active-war table. A completed commission within the 5 days time frame, scores the relating art group one point, which is accounted via a GET /api/artgroup/war endpoint.
And if requested the server checks the war status, if the war is expired (after the 5 days mark), then the war gets settled. The server also runs a periodic 5 hours fallback check, if noone request the war status.

## Fusing old seperate features to newer ones. - Territorial Art - 11_12_2026

There is a rule in game design saying, if your game misses something, don´t add something new, moreso cut something old and work on the old features. Following this, I am restructuring the artscape and artgroup features - combining them. Before, you would add your geo locations when registering, making you be able to draw on the world map, where your home was. But now this is cut off and only art groups get random locations on the map, where they can call home and draw on it, expanding if they complete commissions or win art wars.

I first off started with restructuring the backend, cutting of old logics I don´t need anymore like geocode and adding new APIS and expanding the data model. The strokes an artist draws are now also tied to the art group and art groups also store their home location.

And there was a logic flaw, claiming art groups homes at water, which I don´t want. Artgroup´s should only populate on land, like in the real world. So I implemented a land-only geo map data set, on where the random home location will now set. Sampling if the home location is on water. And also the POST api for strokes will be declined if the stroke is on water. The database fallback is London, which is funny.
But the land data is only approximate, which makes coastlines not quite precise, which is a flaw, I am willing to sacrifice, maybe fixxing it later on. Right now I first want to lay down the foundation of the app.

## Art Conventions - A way of collaborating two art groups with one another - 11_12_2026

Now I am working on a feature for collaborating two art groups with one another, so called Art Conventions. How this works is, the commissioner can choose two art groups in his commission creation. Those art groups will have a field for their art conventions, so they can look up, who they partnering with and what for. They can apply to it, and the applicants are getting screened and accepted/declined like usually.

Right now I implemented the backend work for it, again expanding the data model, with a join table showing which commissions belong to which art group and corrected API instructions making artists being able to request the commissions related to their art group.

12_12_2026 and now the frontend is finished also. I made sure Art Conventions are only applicable through the art group screens, so the user distincts commissions from one another. But the rest stayed the same, the same process like every other commission.

## Retainers! - A way for for commissioners to get different variants of the same art style - 12_12_2026

This feature makes it possible for commissioners to complete retainer contracts with whole art groups. How that works is, the commissioners make the retainers to art groups, in the art group one artists gets chosen via randomness and is offered to take on the retainer. If he accepts, then a commission is created with him and the commissioner and the rest goes on as usual, after the commission is finished, another is found again via randomness for the next commission. If he declined the initial offer, then it would immediatly find another artists to offer. This is good for commissioners, that have weekly posters/social media/etc. they post and they want different variants but similiar looks.

Again I started off with the back-end, creating a new data model - the retainers. Retainers essentially are just the agreement between commissioners and art groups, they will call up an service, that will check if the user agreed and if so it´ll created a commission.

The API and service worker is now in placing, checking every 5 hours, if a retainer is due. I set it to 5 hours, because I don´t want it ressource-heavy for now and these can change after deployement. But the service worker does what it should, selecting a random artists, offering him the commission and starting it if so.

## Still developing retainers 18_12_2026

Right now I am implementing the front-end side of it.

I also saw, that the Territorial-Art still isn´t developed fully. It still needs the feature to gain more territorial.

Now I almost completed the front end for it, implementing the artists side of things. Although this implementation needed one change to made, that is, when retainers are created they immediatly picked one artists in the target art group, but I thought it would be better for the owner to approve the retainer and let him start it.

I added a way for retainers and art group owners to cancel retainers. Canceling retainers will just close of the agreement, ongoing commissions coming from the retainer, will still be active until the commissioner also closes them off. Commissioners also have a field to manage their retainers now.

## Added territorial growth for Territorial-Art 18_12_2026

For every completed commission of an artist, his art group keeps track of that with completion credits. And for every completion credit, the territory of the corresponding art group growths for 300m. So you got more and more space to draw!
With the limitation of not entering the territory of others, so there is the cap. Art group territories are shaped like a circle, for simplicity purposes. And with an easy equation, taking the enemy art group home location and radius, we can calculate if you would expand into enemy territory. If so, then you cannot expand any further. This gives room to involve the art-war feature in later app-versions. Right now I will concentrate on other stuff.
The Agent also wrote an Test.js for the territorial equation.

## Added Password Reset function 19_12_2026

I added a email supported password reset function via Resend. I copied the variables in my env and env.example but this step can be fully completed after deployment, hence I have to enter my values in the runtime variables at the host site, for my resend email to be verified.

I also checked the mobile compatibility and it works fine :thumpsup:

Now I implemented web-push for messages and calls.

## All features are set! Further doings 21_12_2026

The features are all set, which means, I can start rounding off the developement. Starting with testings, after that I will set up the production data banks and deploy the app.

## Not quite there - UI and UX polish 22_12_2026

So the app doesn´t look and feel right quite yet, so I am working on UX changes, starting with an UI polish and implementing an progress display for the registration and art group creation step-wise forms.

By cutting some of the earlier features, the burger menu became more obsolete. So now I am cutting it, because it costs the user one click more for something we can solve cleverer.
The now cleverer solution is a side menu, which stays open until the artist closes it. It carries three entries right now.

23_12_2026 I just finished the UI polish. Just going over every page and working on the flaws I catch. Which mostly consisted of the lack of graphical displays, so I implemented more icons, re-wrote and added text to make it all more clearer and intuitive. I can now work further on the unit tests.

## Back to unit testing 23_12_2026

I rewrote the vitest config, so the command 'npx vitest run' only tests the backend.

This is the final result for the backend folder:

File                    | % Stmts | % Branch | % Funcs | % Lines | Uncovered Lines
------------------------|---------|----------|---------|---------|
All files               |   83.62 |    76.26 |   86.47 |   84.61 | 

Now I am starting to test the front-end with cypress, which I already set up and wrote the first test. But I am stil expierencing issues.

24_12_2026: The cypress tests are also in place covering, register & login, creating a commission and retainer, applying to those and creating an artgroup. So I have every big API covered (except chats, but these are difficult to access from newly generated accounts)

Now I can migrate to mySQL and S3 and deploy my app.

## Deployment ! 24_12_2026

Frontend (React/Next.js) --- static build --- humanrenaissance.de --- express delivery
Backend (Express) --- Node.js App --- humanrenaissance.de/api --- konsoleH node.js
Databanks --- MySQL/S3 --- localhost(server) --- konsoleH DB

The frontend and backend will be deployed on the same domain. For that I implemented relative path routing and the index.html as the fallback. Also express handles the routing.

I also migrated a MySQL databank but I am not implementing a S3 object key store right now, because they are not included in the Hetzner Ansbach Student programm, hence I would have to pay 8€/month.

Uploaded my files onto the domain web, but it only accepts node version 24, which is why I am downgrading now from version 26.

25_12_2026: Hetzner, my server-service, doesn´t support CORS, so I removed it out of my setup.

Now the web-site is up and running! I still need to do the http to https- redirect and then I can start designing the landing page. The https redirect is a native hetzner function, that can just be toggled on.

## End of Deployment & Landing Page - 28_12_2026

The app is finally up and running at https://humanrenaissance.de. I designed and implemented a landing page, which fits the whole style of the app. For the hero image I took cc-0 artworks from the national art gallery, put them in a collage and applied a gradient map to it, so it is more orange like the brand colors.

## Still pushing some things - 29_12_2026

The backend code in its current form is not quite scalable, since route files are very big and hold at least 1000 lines of code. I will refactor the backend code.

### Responsibilty of my code

So I have worked this far, but my code is pretty nested. I will first bring these nestedness to paper before solving it.

artgroup.js is essentially responsible for the things that artgroups do, but that includes art wars and territorial art, which itself is a large part, that could be refactored. It carries substantial business logic where each handler carries much burry. F.e. POST /artgroup/:id/join has visibility check, join-request, membership check.
Also very essential is commission.js, which carries 900 lines of code.

And I saw that my scripts have many cross-areas. So commission is talking with artgroup & chat handlers.

For now I just refactored most of the HTTP codes from commission.js to commission.service.js, making commission.js leaner from 900 lines of code down to 300! I will continue with the rest. P.s. there is already a commissionService.js which is more a service worker for retainer due dates. I will also unriddle this later on. And I gotta keep in mind that here and there I have to regularly check and edit the test files.

It´s the first day of the year, I just finished refactoring my backend code and restructured the folder structure, so it´s more readable. It follows a structure logic, where it is all grouped under /server/modules/[context]/*.

### Still some parts are not quite sitting yet - 01_01_2027

My code quality is not at its best yet. I still have some Business logic in route handlers and services are accessing prisma modules from other modules. I will continue to work on this.

02_01_2027: My backend restructuring is in place, there should be no cross module prisma accesses and the refactoring is also complete and very clear.

## Everything is set now - 02_01_2027

I took care of the chaos of my backend code, with that the current developement cycle will come to an end.