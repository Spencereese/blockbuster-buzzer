/* Secret Words word list. Written for Game Night: common, family-friendly
   words. ES5 so the TV could load it too. */
(function (root) {
  "use strict";
  var WORDS = (
    "acorn airport alarm alien alley anchor ankle antler apron arcade arrow attic avocado " +
    "backpack bacon badge bagel bakery balcony balloon banana bandage banjo barn basket bathtub battery beach beard " +
    "beaver bedroom beehive bell belt bench bicycle binder biscuit blanket blender blizzard bonfire bookshelf boot " +
    "bottle bowl bracelet branch bread brick bridge broom bubble bucket buffalo bulldozer bunny burrito bus butter " +
    "button cabin cactus cake calendar camel camera campfire candle cannon canoe canyon cape carpet carrot castle " +
    "caterpillar cave ceiling cello chalk cheese cherry chess chicken chimney chocolate circus classroom cliff clock " +
    "closet cloud clown coach coconut coffee comet compass cookie corn costume cotton couch cowboy crab crayon " +
    "cricket crown crystal cupcake curtain cushion daisy dentist desert diamond dinosaur dolphin donut doorbell " +
    "dragon drawer dream drum duck dumpling eagle earring easel echo eclipse elbow elevator elf envelope eraser " +
    "fairy faucet feather fence ferry fiddle firefly fireworks fishbowl flag flamingo flashlight flute fog fork " +
    "fossil fountain fox freezer frog frost garage garden garlic geyser ghost giant gift ginger giraffe glacier " +
    "glove glue goalie goat goggles goldfish gorilla grape grass gravy guitar gumball hammer hammock hamster " +
    "harbor harp hat hedgehog helmet hiccup highway hippo hockey honey hoodie hook horizon horse hose hotel " +
    "hurricane igloo iguana island jacket jaguar jam jar jeans jelly jigsaw joker juggler jungle kangaroo kayak " +
    "kettle key keyboard kite kitten kiwi knight koala ladder ladybug lagoon lamp lantern laptop lasso lava " +
    "lawnmower leaf lemon library lighthouse lightning lime lion lizard llama lobster locker lollipop lunchbox " +
    "magnet mailbox mammoth mango map marble market mask meadow medal melon mermaid meteor microphone mirror " +
    "mitten monkey moon moose mop mosquito motorcycle mountain muffin mushroom museum mustache mustard nachos " +
    "napkin necklace nest noodle notebook nugget oatmeal ocean octopus office olive onion orbit orchard ostrich " +
    "otter oven owl paddle paintbrush pajamas pancake panda parade parrot passport pasta peach peacock peanut " +
    "pebble pelican pencil penguin pepper piano pickle picnic pie pigeon pillow pilot pineapple pirate pizza " +
    "planet plum pocket popcorn porch postcard potato pretzel pudding puddle pumpkin puppet puppy pyramid quilt " +
    "rabbit raccoon radio raft rainbow raisin rattle recess referee reindeer remote rhino ribbon rocket rodeo " +
    "roller roof rooster rope ruler saddle sailboat salad sandal sandwich satellite saxophone scarecrow scarf " +
    "scissors scooter seahorse seal seesaw shadow shark shell sheriff shovel sink skateboard skeleton ski skunk " +
    "sled slide slipper sloth snail snorkel snowman soap sock sofa spaghetti spider sponge spoon squirrel " +
    "stadium stage stamp starfish statue sticker stopwatch storm strawberry submarine suitcase sunflower " +
    "sunglasses superhero swamp sweater swing taco tadpole tambourine teapot teddy telescope tent thunder " +
    "ticket tiger toaster toboggan toothbrush tornado tortoise towel tractor trampoline treasure treehouse " +
    "trophy truck trumpet tuba tulip tunnel turkey turtle tuxedo umbrella unicorn vacuum valley vampire vase " +
    "violin volcano waffle wagon walrus wand wardrobe waterfall watermelon whale wheel whistle wig windmill " +
    "wizard wolf yacht yogurt yoyo zebra zipper zoo"
  ).split(" ");
  root.WORDS_LIST = WORDS;
})(typeof window !== "undefined" ? window : this);
