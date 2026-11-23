# SPACE projector photos

The selected images are in `SPACE selected/`. E visits a shuffled sequence
without repeats until a round is complete; Q returns through the browsing
history, and E follows that history before continuing the shuffle.
Only the current image and one upcoming image are held as textures.

The photo workbook is kept outside the public directory. Update its
`Description`, `Description EN`, and `Date` columns, then regenerate
the site captions from the repository root:

~~~sh
npm run projector:captions -- "path/to/SPACE 照片信息.xlsx"
~~~

The `File` column must match the files in `SPACE selected/`. Location and
original filenames remain in the workbook and are not copied to site captions.
