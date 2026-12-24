# Course site source

`python3 build.py` joins these parts into `index.html`:
`engine-template.html` (animation engine), `extra.css` and `views.js` (plan, labs, costs), `labs1-3.js` (labs), `project.js` (links from labs to this project), `lessons.js` and `lessons2.js` (animated lessons and practice).

Check the lesson data: `PLAYWRIGHT=../node_modules/playwright/index.mjs node check.mjs index.html --lint`
