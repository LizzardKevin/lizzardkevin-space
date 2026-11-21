# SPACE projector photos

Set playback order in [the projector image list](../../../src/scenes/projector/projectorImageDirectory.ts).
Each path starts in this directory. Q steps backward and E steps forward, with
wraparound. The list is independent of the works catalog.

For personal photos, put the originals in a local folder such as
projector-selection/life/source/ and run the following from the repository root.

~~~sh
npm run projector:optimize
~~~

Add the resulting paths such as life/optimized/evening.webp to the image list.
Include the optimized files you want to publish. Keep private originals outside
the deployed public tree once the optimized copies are ready.
