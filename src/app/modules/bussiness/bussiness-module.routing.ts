import { NgModule } from "@angular/core";
import { HomeComponent } from "./pages/home/home.component";
import { RouterModule, Routes } from "@angular/router";
import { CharacterSelectionComponent } from "./pages/character-selection/character-selection.component";
import { WorldGeneratorComponent } from "./pages/world-generator/world-generator.component";
import { QuestViewComponent } from "./pages/quest-view/quest-view.component";
import { MarketplaceComponent } from "./pages/marketplace/marketplace.component";
import { AssetsViewComponent } from "./pages/assets-view/assets-view.component";
import { hasAssetsGuard } from "./guards/assets.guard";
import { ManagementComponent } from "./pages/management/management.component";

const routes: Routes =[
    {
        path: '',
        redirectTo:"home",
        pathMatch: 'full'
    },
    {
        path: 'home',
        component: HomeComponent
    },
    {
        path: 'management',
        component: ManagementComponent
    },
    {
        path: 'character/select',
        component: CharacterSelectionComponent,
        canActivate: [hasAssetsGuard]
    }, 
    {
        path: 'world/generator',
        component: WorldGeneratorComponent,
        canActivate: [hasAssetsGuard]
    },
    {
        path: 'game/quest',
        component: QuestViewComponent
    },
    {
        path: 'assets',
        component: AssetsViewComponent,
    },
    {
        path: 'marketplace',
        component: MarketplaceComponent
    }
]

@NgModule({ 
    imports: [
        RouterModule.forChild(routes),
    ],
    exports:[
        RouterModule
    ]
})

export class BussinessRoutingModule {};