# Keep B’s layout and A’s button placement

[Back to Sian](../README.en.md) · [한국어](CHECKOUT.ko.md) · [Illustrated guide in Korean](tutorial-ko.png)

After a card is declined, where should the shopper switch cards? Use Sian 1.5.0 to try three alternatives. The sample pages use Korean labels. They run locally, take no payments and need no AI account.

## 1. Open four screens

Extract the [repository ZIP](https://github.com/Rockbell7777/Sian/archive/refs/heads/main.zip). Drop all four files in `docs/examples/checkout` onto Home. Under **Mark original**, select `00-original.html`. Name the options and choose **Open**. Letters follow file order.

| File | Name | What changes |
|---|---|---|
| [00-original.html](examples/checkout/00-original.html) | Original | The shopper can switch cards next to the card number. |
| [A-banner.html](examples/checkout/A-banner.html) | Banner | The button and error move to a banner above the order. |
| [B-payment.html](examples/checkout/B-payment.html) | Payment first | Payment goes on the left, with the order summary on the right. |
| [C-dialog.html](examples/checkout/C-dialog.html) | Dialog | A dialog explains the problem and offers a next step. |

To try your own project, open an existing screen in Sian, choose **Home → Design brief** and include your draft under **Compare with**. Paste the request into a coding chat with local command access. Include any project details the assistant needs. The request contains the launch command and your instructions. It omits the screen contents and conversation history.

## 2. Pick what to keep

Select Payment first and choose **Use as base**. Ask to keep the order summary on the right. Select Banner and choose **Reference**. Leave a note asking to put the button next to the error. In **Pair**, pin a design on the left and use the arrow keys to switch the other one.

![Four checkout screens in Sian with B as the base and A as the reference](checkout-grid.png)

## 3. Try a change

In Payment first, choose **Edit design**. Drag the white button next to the card number up into the orange alert. Double-click its label and replace it with “Switch cards”. Choose a background color. Leave the input, select the button and press **C** to add a note asking for the button beside the error on desktop and below it on mobile. Hold **Space** to check the original.

![Button moved into the alert, with a new label, colors and a note](checkout-edit.png)

## 4. Share both versions

Return to **Compare** and choose **Prepare review**. Check that both names are present. **Review one** in the editor replaces the selection with just the current design. The selected versions stay fixed while you edit the drafts.

Use **Chat → Copy as one image** to paste [both screens and notes](checkout-review.png) into a chat. For a local coding tool, use **CLI → Copy command**. With MCP connected, copy the request from the **MCP** tab.

## 5. Check the implementation

After you agree on the layout, ask your assistant to implement it. To practice, choose **Add implementation** and select [checkout-result.html](examples/checkout-result.html) one level above the four input files. Sian links this example to the base you reviewed.

Open the result in a browser and narrow the window. The button moves below the message. This responsive behavior comes from CSS in the sample implementation. Dragging the button in Sian records the proposed placement on a copy.
